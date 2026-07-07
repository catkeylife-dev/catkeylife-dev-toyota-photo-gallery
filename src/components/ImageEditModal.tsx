import React, { useState, useEffect, useMemo } from 'react';
import { X, Save, AlertCircle, Info, Sparkles, FolderPlus, Check } from 'lucide-react';
import { Vehicle, Album, VehicleImage } from '../types';
import { updateVehicleImageMetadata } from '../firebase';

interface ImageEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  photo: VehicleImage | null;
  vehicles: Vehicle[];
  albums: Album[];
  onSuccess: (updatedPhoto: VehicleImage) => Promise<void>;
}

export default function ImageEditModal({
  isOpen,
  onClose,
  photo,
  vehicles,
  albums,
  onSuccess
}: ImageEditModalProps) {
  // Local state
  const [title, setTitle] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [catalogType, setCatalogType] = useState<'car_images' | 'accessory_images'>('car_images');
  const [selectedAlbumId, setSelectedAlbumId] = useState('');
  const [color, setColor] = useState('');
  const [version, setVersion] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<'approved' | 'inactive' | 'archived'>('approved');

  // Multi-vehicle accessory support
  const [applicableVehicleIds, setApplicableVehicleIds] = useState<string[]>([]);
  const [applyToAllVehicles, setApplyToAllVehicles] = useState<boolean>(false);
  const [selectedAlbumIds, setSelectedAlbumIds] = useState<string[]>([]);
  const [accessoryCategory, setAccessoryCategory] = useState<string>('');

  // Accessory search and filters states
  const [accessorySearchQuery, setAccessorySearchQuery] = useState('');
  const [accessoryFilterChip, setAccessoryFilterChip] = useState<'all' | 'global' | 'vehicle' | 'selected'>('all');

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Load photo values when photo changes or modal opens
  useEffect(() => {
    if (photo && isOpen) {
      setTitle(photo.title || '');
      setSelectedVehicleId(photo.vehicleId || '');
      setCatalogType(photo.catalogType || 'car_images');
      setSelectedAlbumId(photo.albumIds?.[0] || '');
      setColor(photo.color || '');
      setVersion(photo.version || '');
      setTagsInput(photo.tags ? photo.tags.join(', ') : '');
      setNote(photo.note || '');
      setStatus(photo.status === 'pending' ? 'approved' : (photo.status as 'approved' | 'inactive' | 'archived') || 'approved');
      
      // Load accessory fields
      setApplicableVehicleIds(photo.applicableVehicleIds || (photo.vehicleId ? [photo.vehicleId] : []));
      setApplyToAllVehicles(photo.applyToAllVehicles || false);
      setSelectedAlbumIds(photo.albumIds || (photo.albumIds?.[0] ? [photo.albumIds[0]] : []));
      setAccessoryCategory(photo.accessoryCategory || '');
      
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [photo, isOpen]);

  // Handle active cars & catalogs cascading dropdowns
  const filteredAlbums = useMemo(() => {
    return albums.filter(
      a => {
        if (catalogType === 'accessory_images') {
          const isGlob = a.scope === 'global' || a.isGlobal === true || a.vehicleId === 'global' || !a.vehicleId || a.vehicleId === '';
          const isSelected = a.scope === 'selected_vehicles' && a.vehicleIds && a.vehicleIds.includes(selectedVehicleId);
          const isOldMatch = a.vehicleId === selectedVehicleId;
          return a.catalogType === 'accessory_images' && a.status === 'active' && (isGlob || isSelected || isOldMatch);
        }
        return a.vehicleId === selectedVehicleId && a.catalogType === catalogType && a.status === 'active';
      }
    );
  }, [selectedVehicleId, catalogType, albums]);

  const getVehicleNameById = (vhId?: string | null) => {
    if (!vhId) return 'Dùng chung';
    if (vhId === 'global') return 'Dùng chung';
    const v = vehicles.find((item) => item.id === vhId);
    return v ? v.name : 'Dùng chung';
  };

  const filteredAccessoryAlbums = useMemo(() => {
    if (catalogType !== 'accessory_images') return [];
    
    // Start with all active accessory albums corresponding to selectedVehicleId
    let list = albums.filter(a => {
      if (a.catalogType !== 'accessory_images' || a.status !== 'active') return false;
      const isGlob = a.scope === 'global' || a.isGlobal === true || a.vehicleId === 'global' || !a.vehicleId || a.vehicleId === '';
      const isSelected = a.scope === 'selected_vehicles' && a.vehicleIds && a.vehicleIds.includes(selectedVehicleId);
      const isOldMatch = a.vehicleId === selectedVehicleId;
      return isGlob || isSelected || isOldMatch;
    });
    
    // Filter by Search Query
    if (accessorySearchQuery.trim()) {
      const q = accessorySearchQuery.toLowerCase().trim();
      list = list.filter(album => {
        const anyAlbum = album as any;
        const displayAlbumName = anyAlbum.name || anyAlbum.title || "Album chưa đặt tên";
        const displayVehicleName = anyAlbum.vehicleName || anyAlbum.vehicle?.name || getVehicleNameById(anyAlbum.vehicleId) || "Dùng chung";
        const isGlobalAlbum = (!anyAlbum.vehicleId || anyAlbum.vehicleId === 'global') && !anyAlbum.vehicleName;
        const globalStr = isGlobalAlbum ? "dùng chung" : "";
        
        return (
          displayAlbumName.toLowerCase().includes(q) ||
          displayVehicleName.toLowerCase().includes(q) ||
          globalStr.includes(q)
        );
      });
    }
    
    // Filter by Filter Chip
    if (accessoryFilterChip === 'global') {
      list = list.filter(album => {
        const anyAlbum = album as any;
        return (!anyAlbum.vehicleId || anyAlbum.vehicleId === 'global') && !anyAlbum.vehicleName;
      });
    } else if (accessoryFilterChip === 'vehicle') {
      list = list.filter(album => {
        const anyAlbum = album as any;
        return anyAlbum.vehicleId && anyAlbum.vehicleId !== 'global';
      });
    } else if (accessoryFilterChip === 'selected') {
      list = list.filter(album => selectedAlbumIds.includes(album.id));
    }
    
    return list;
  }, [albums, catalogType, accessorySearchQuery, accessoryFilterChip, selectedAlbumIds, vehicles, selectedVehicleId]);

  // Auto Reset Album when Vehicle or Catalog Type changes
  const handleVehicleChange = (newVehicleId: string) => {
    setSelectedVehicleId(newVehicleId);
    if (catalogType !== 'accessory_images') {
      const possibleAlbums = albums.filter(
        a => a.vehicleId === newVehicleId && a.catalogType === catalogType && a.status === 'active'
      );
      if (!possibleAlbums.some(a => a.id === selectedAlbumId)) {
        setSelectedAlbumId('');
      }
    }
  };

  const handleCatalogTypeChange = (newCatalogType: 'car_images' | 'accessory_images') => {
    setCatalogType(newCatalogType);
    if (newCatalogType === 'accessory_images') {
      const possibleAlbums = albums.filter(
        a => a.catalogType === 'accessory_images' && a.status === 'active'
      );
      if (!possibleAlbums.some(a => selectedAlbumIds.includes(a.id))) {
        setSelectedAlbumIds(possibleAlbums[0] ? [possibleAlbums[0].id] : []);
        setSelectedAlbumId(possibleAlbums[0]?.id || '');
      }
    } else {
      const possibleAlbums = albums.filter(
        a => a.vehicleId === selectedVehicleId && a.catalogType === 'car_images' && a.status === 'active'
      );
      if (!possibleAlbums.some(a => a.id === selectedAlbumId)) {
        setSelectedAlbumId(possibleAlbums[0]?.id || '');
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photo) return;

    if (!title.trim()) {
      setErrorMessage('Vui lòng nhập tiêu đề cho hình ảnh.');
      return;
    }

    if (catalogType === 'car_images') {
      if (!selectedVehicleId) {
        setErrorMessage('Vui lòng chọn dòng xe liên kết.');
        return;
      }
      if (!selectedAlbumId) {
        setErrorMessage('Vui lòng chọn hoặc tạo album phù hợp cho dòng xe.');
        return;
      }
      const activeAlb = albums.find(a => a.id === selectedAlbumId);
      if (activeAlb && activeAlb.vehicleId !== selectedVehicleId) {
        setErrorMessage('Album hiện tại không thuộc dòng xe mới. Vui lòng chọn album phù hợp.');
        return;
      }
    } else {
      if (!applyToAllVehicles && applicableVehicleIds.length === 0) {
        setErrorMessage('Vui lòng chọn ít nhất một dòng xe áp dụng phụ kiện.');
        return;
      }
      if (selectedAlbumIds.length === 0) {
        setErrorMessage('Vui lòng chọn ít nhất một album phụ kiện dùng chung.');
        return;
      }
    }

    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    // Clean tags
    const tagsArray = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map(tag => tag.trim())
          .filter(tag => tag.length > 0)
        )
    ) as string[];

    const currentVehicleId = catalogType === 'car_images' ? selectedVehicleId : (applicableVehicleIds[0] || selectedVehicleId || 'global');
    const currentVehicleObj = vehicles.find(v => v.id === currentVehicleId);
    const applicableVehicleObjs = vehicles.filter(v => (catalogType === 'accessory_images' ? applicableVehicleIds : [currentVehicleId]).includes(v.id));
    const applicableVehicleNames = applicableVehicleObjs.map(v => v.name);

    const targetAlbumId = catalogType === 'accessory_images' ? (selectedAlbumIds[0] || '') : selectedAlbumId;
    const targetAlbumObj = albums.find(a => a.id === targetAlbumId);
    const targetAlbumName = targetAlbumObj ? targetAlbumObj.name : 'Chung';

    const updatedData = {
      title: title.trim(),
      vehicleId: currentVehicleId,
      vehicleName: currentVehicleObj?.name || 'Phụ kiện dùng chung',
      catalogType,
      albumId: targetAlbumId,
      albumName: targetAlbumName,
      albumIds: catalogType === 'accessory_images' ? selectedAlbumIds : [selectedAlbumId],
      color: color.trim(),
      version: version.trim(),
      tags: tagsArray,
      note: note.trim(),
      status: status,
      applicableVehicleIds: catalogType === 'accessory_images' ? applicableVehicleIds : [selectedVehicleId],
      applicableVehicleNames: catalogType === 'accessory_images' ? applicableVehicleNames : [currentVehicleObj?.name || ''],
      applyToAllVehicles: catalogType === 'accessory_images' ? applyToAllVehicles : false,
      accessoryCategory: catalogType === 'accessory_images' ? accessoryCategory.trim() : '',
      type: catalogType === 'car_images' ? 'car_image' as const : 'accessory' as const
    };

    console.log("Updating image:", photo.id);
    console.log("Old image:", photo);
    console.log("Updated data:", updatedData);

    try {
      await updateVehicleImageMetadata(photo.id, updatedData);

      const fullUpdatedPhoto: VehicleImage = {
        ...photo,
        ...updatedData,
        status: status as any,
        updatedAt: new Date().toISOString()
      };

      setSuccessMessage('Cập nhật thông tin hình ảnh thành công!');
      
      // Load parent data again with fresh photo representation for visual routing
      await onSuccess(fullUpdatedPhoto);

      // Close modal right away
      onClose();
    } catch (err: any) {
      console.error("Lỗi cập nhật Firestore:", err);
      setErrorMessage(`Không thể cập nhật ảnh: ${err?.message || String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !photo) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#080808]/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl p-6 md:p-8 text-neutral-100 overflow-hidden my-8">
        {/* Soft decorative background glow */}
        <div className="absolute top-[-50px] left-[-50px] w-64 h-64 bg-[#EB0A1E]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center justify-between border-b border-neutral-800 pb-4 mb-6">
          <div className="flex items-center gap-2">
            <span className="w-2 h-6 bg-[#EB0A1E] rounded-md inline-block" />
            <h3 className="text-lg font-extrabold tracking-tight">Sửa thông tin hình ảnh</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-neutral-850 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thumbnail Preview Area */}
        <div className="flex items-center gap-4 bg-white/[0.02] p-3 rounded-lg border border-white/5 mb-6">
          <img
            src={photo.imageUrl}
            alt="Preview"
            className="w-16 h-16 object-cover rounded-md border border-white/10 shrink-0 bg-neutral-950"
            referrerPolicy="no-referrer"
          />
          <div className="truncate">
            <p className="text-[10px] text-neutral-500 font-mono">ĐƯỜNG DẪN ẢNH CHỐNG CHẶN CORS</p>
            <p className="text-xs text-neutral-300 font-mono truncate">{photo.imageUrl}</p>
            <p className="text-[10px] text-neutral-500 mt-0.5">ID: {photo.id}</p>
          </div>
        </div>

        {/* Feedback Messages */}
        {errorMessage && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-200 text-xs px-4 py-3 rounded-lg flex items-center gap-2.5 mb-6">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <p className="flex-1">{errorMessage}</p>
          </div>
        )}

        {successMessage && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-200 text-xs px-4 py-3 rounded-lg flex items-center gap-2.5 mb-6">
            <Info className="w-4 h-4 text-emerald-500 shrink-0" />
            <p className="flex-1">{successMessage}</p>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Title */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Tiêu đề hình ảnh *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Vios 2026 - Khoang Lái Ghế Da"
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none placeholder-neutral-600 transition-all font-medium"
              />
            </div>

            {/* Catalog Type */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Phân loại ảnh trưng bày *</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleCatalogTypeChange('car_images')}
                  className={`py-3 px-4 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    catalogType === 'car_images'
                      ? 'bg-neutral-800 border-[#EB0A1E] text-white shadow-inner'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-450 hover:text-white'
                  }`}
                >
                  🚙 Ảnh xe thực tế
                </button>
                <button
                  type="button"
                  onClick={() => handleCatalogTypeChange('accessory_images')}
                  className={`py-3 px-4 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    catalogType === 'accessory_images'
                      ? 'bg-neutral-800 border-[#EB0A1E] text-white shadow-inner'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-450 hover:text-white'
                  }`}
                >
                  📦 Phụ kiện công nghệ
                </button>
              </div>
            </div>

            {/* Conditional vehicle options based on Catalog Type */}
            {catalogType === 'car_images' ? (
              <>
                {/* Vehicle Selection */}
                <div className="space-y-1.5 md:col-span-1">
                  <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Dòng xe liên kết *</label>
                  <select
                    required={catalogType === 'car_images'}
                    value={selectedVehicleId}
                    onChange={(e) => handleVehicleChange(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none transition-all cursor-pointer font-medium"
                  >
                    <option value="">-- Chọn dòng xe Toyota --</option>
                    {vehicles.map(v => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </select>
                </div>

                {/* Album Selection Cascading */}
                <div className="space-y-1.5 md:col-span-1">
                  <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block flex items-center gap-1">
                    <FolderPlus className="w-3.5 h-3.5 text-red-500" />
                    Album mục tiêu *
                  </label>
                  <select
                    required={catalogType === 'car_images'}
                    value={selectedAlbumId}
                    onChange={(e) => setSelectedAlbumId(e.target.value)}
                    disabled={!selectedVehicleId}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
                  >
                    <option value="">{selectedVehicleId ? '-- Chọn album con --' : 'Vui lòng chọn xe trước'}</option>
                    {filteredAlbums.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div className="space-y-4 md:col-span-2 bg-neutral-950/60 p-4 border border-neutral-850 rounded-2xl">
                <div className="flex items-center justify-between border-b border-neutral-850 pb-2">
                  <label className="text-[11px] font-black text-neutral-400 uppercase tracking-wider block font-mono">Dòng xe áp dụng phụ kiện</label>
                  <label className="flex items-center gap-2 text-xs font-bold text-neutral-200 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={applyToAllVehicles}
                      onChange={(e) => setApplyToAllVehicles(e.target.checked)}
                      className="rounded border-neutral-700 text-[#EB0A1E] focus:ring-[#EB0A1E] h-4 w-4 bg-neutral-950"
                    />
                    <span>Áp dụng cho tất cả dòng xe</span>
                  </label>
                </div>

                {!applyToAllVehicles && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] text-neutral-500 font-bold block">Tích chọn các dòng xe tương thích:</span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                      {vehicles.map((v) => {
                        const isChecked = applicableVehicleIds.includes(v.id);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setApplicableVehicleIds(prev => {
                                if (prev.includes(v.id)) {
                                  return prev.filter(id => id !== v.id);
                                } else {
                                  return [...prev, v.id];
                                }
                              });
                            }}
                            className={`py-2 px-3 text-left rounded-lg text-[11px] font-bold border transition-all truncate cursor-pointer ${
                              isChecked 
                                ? 'bg-[#EB0A1E]/10 border-[#EB0A1E] text-white font-extrabold' 
                                : 'bg-neutral-950 border-neutral-850 text-neutral-450 hover:text-white hover:border-neutral-700'
                            }`}
                          >
                            {isChecked ? '✓ ' : '+ '} {v.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-neutral-400 block">Tên loại phụ kiện phụ (Ví dụ: Thảm sàn, Camera...)</label>
                  <input
                    type="text"
                    value={accessoryCategory}
                    onChange={(e) => setAccessoryCategory(e.target.value)}
                    placeholder="Thảm sàn, Phim cách nhiệt, Camera..."
                    className="w-full bg-neutral-950 border border-neutral-850 text-white rounded-lg px-3 py-2 text-xs focus:border-[#EB0A1E] focus:outline-none"
                  />
                </div>

                <div className="space-y-3.5 border-t border-neutral-850 pt-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Album / Danh mục phụ kiện * (Có thể chọn nhiều)</label>
                  </div>

                  {/* Vùng album đã chọn */}
                  <div className="bg-neutral-950 p-3.5 border border-neutral-850 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block font-mono">
                        Album phụ kiện đã chọn ({selectedAlbumIds.length})
                      </span>
                      {selectedAlbumIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedAlbumIds([])}
                          className="text-[10px] text-neutral-500 hover:text-red-400 font-bold"
                        >
                          Xóa tất cả
                        </button>
                      )}
                    </div>
                    {selectedAlbumIds.length > 0 ? (
                      <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-1">
                        {selectedAlbumIds.map(id => {
                          const albumItem = albums.find(a => a.id === id) as any;
                          if (!albumItem) return null;
                          const displayAlbumName = albumItem.name || albumItem.title || "Album chưa đặt tên";
                          const displayVehicleName = albumItem.vehicleName || albumItem.vehicle?.name || getVehicleNameById(albumItem.vehicleId) || "Dùng chung";
                          return (
                            <div
                              key={id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#EB0A1E]/10 border border-[#EB0A1E]/30 rounded-lg text-xs text-neutral-200"
                            >
                              <span className="font-bold">{displayAlbumName}</span>
                              <span className="text-neutral-500 text-[10px]">&bull;</span>
                              <span className="text-neutral-400 text-[10px]">{displayVehicleName}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAlbumIds(prev => prev.filter(item => item !== id));
                                }}
                                className="hover:bg-red-950/40 p-0.5 rounded text-neutral-400 hover:text-red-500 transition-colors cursor-pointer ml-0.5"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500 italic block">Chưa chọn album phụ kiện.</span>
                    )}
                  </div>

                  {/* Ô tìm kiếm */}
                  <div className="relative">
                    <input
                      type="text"
                      value={accessorySearchQuery}
                      onChange={(e) => setAccessorySearchQuery(e.target.value)}
                      placeholder="Tìm album theo tên hoặc dòng xe..."
                      className="w-full bg-neutral-950 border border-neutral-850 text-white rounded-xl pl-4 pr-10 py-3 text-xs focus:border-[#EB0A1E] focus:outline-none focus:ring-1 focus:ring-[#EB0A1E] transition-all"
                    />
                    {accessorySearchQuery ? (
                      <button
                        type="button"
                        onClick={() => setAccessorySearchQuery('')}
                        className="absolute inset-y-0 right-3 flex items-center text-neutral-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-neutral-400">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                    )}
                  </div>

                  {/* Chip bộ lọc */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 scrollbar-thin snap-x">
                    {[
                      { id: 'all', label: 'Tất cả' },
                      { id: 'global', label: 'Dùng chung' },
                      { id: 'vehicle', label: 'Theo dòng xe' },
                      { id: 'selected', label: `Đã chọn (${selectedAlbumIds.length})` }
                    ].map((chip) => {
                      const isActive = accessoryFilterChip === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setAccessoryFilterChip(chip.id as any)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap snap-align-start transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#EB0A1E] text-white shadow-md font-extrabold'
                              : 'bg-neutral-950 border border-neutral-850 text-neutral-450 hover:text-white'
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Danh sách album */}
                  {filteredAccessoryAlbums.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                      {filteredAccessoryAlbums.map((a) => {
                        const anyAlbum = a as any;
                        const isSelected = selectedAlbumIds.includes(anyAlbum.id);
                        const displayAlbumName = anyAlbum.name || anyAlbum.title || "Album chưa đặt tên";
                        const displayVehicleName = anyAlbum.vehicleName || anyAlbum.vehicle?.name || getVehicleNameById(anyAlbum.vehicleId) || "Dùng chung";
                        const isGlobalAlbum = (!anyAlbum.vehicleId || anyAlbum.vehicleId === 'global') && !anyAlbum.vehicleName;

                        return (
                          <button
                            key={anyAlbum.id}
                            type="button"
                            onClick={() => {
                              setSelectedAlbumIds(prev => {
                                if (prev.includes(anyAlbum.id)) {
                                  return prev.filter(id => id !== anyAlbum.id);
                                } else {
                                  return [...prev, anyAlbum.id];
                                }
                              });
                            }}
                            className={`p-3 rounded-lg text-left border-2 transition-all duration-200 cursor-pointer text-xs flex flex-col justify-between relative overflow-hidden ${
                              isSelected
                                ? 'border-[#EB0A1E] bg-[#EB0A1E]/10 ring-1 ring-[#EB0A1E]'
                                : 'border-neutral-850 bg-neutral-950 text-neutral-400 hover:text-white hover:border-neutral-700'
                            }`}
                          >
                            <div className="space-y-1 w-full min-w-0">
                              <div className="flex items-start justify-between gap-1.5">
                                <div className="space-y-0.5 min-w-0 flex-1">
                                  <span className={`font-extrabold tracking-wide truncate block ${isSelected ? 'text-red-400 font-extrabold' : 'text-neutral-200'}`}>
                                    📁 {displayAlbumName}
                                  </span>
                                  <span className="text-[10px] text-neutral-400 font-medium block truncate">
                                    {displayVehicleName}
                                  </span>
                                </div>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-neutral-900/60 text-[9px] font-mono text-neutral-550">
                              <span>{isGlobalAlbum ? "Dùng chung" : "Theo dòng xe"}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center p-4 border border-dashed border-neutral-850 rounded-xl bg-neutral-950/40">
                      <p className="text-[11px] text-neutral-500 leading-normal">
                        Không tìm thấy album phụ kiện nào phù hợp.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Version */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Phiên bản xe (Ví dụ: 1.5G, Legender)</label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Bản cao cấp, Legender, Sport..."
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none placeholder-neutral-600 transition-all font-medium"
              />
            </div>

            {/* Color */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Màu sắc phối bản (Ví dụ: Trắng ngọc trai)</label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Đỏ cá tính, Đen tuyền..."
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none placeholder-neutral-600 transition-all font-medium"
              />
            </div>

            {/* Search Tags */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Từ khóa / Tags (Phân tách bằng dấu phẩy)</label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="vios, ngoai that, mau trang, camera 360..."
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white focus:border-[#EB0A1E] focus:outline-none placeholder-neutral-600 transition-all font-medium"
              />
            </div>

            {/* Status Selector */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Trạng thái ảnh</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setStatus('approved')}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    status === 'approved'
                      ? 'bg-emerald-950/40 border-emerald-500 text-emerald-400'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  🟢 Hiển thị (Approved)
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('inactive')}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    status === 'inactive'
                      ? 'bg-amber-950/40 border-amber-500 text-amber-400'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  🟡 Ẩn ảnh (Inactive)
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('archived')}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                    status === 'archived'
                      ? 'bg-red-950/40 border-red-500 text-red-400'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  📁 Lưu trữ (Archived)
                </button>
              </div>
            </div>

            {/* Note */}
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-neutral-400" />
                Ghi chú nội bộ / Mô tả kỹ thuật
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Mô tả cụ thể phiên bản, sự phù hợp phụ kiện hoặc góc chụp..."
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs text-white focus:border-[#EB0A1E] focus:outline-none placeholder-neutral-600 transition-all font-medium resize-none"
              />
            </div>
          </div>

          {/* Form Actions footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-800 mt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-xs font-bold rounded-lg text-neutral-300 transition-all disabled:opacity-40 cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-[#EB0A1E] hover:bg-red-600 active:bg-red-700 font-extrabold text-xs text-white rounded-lg select-none transition-all flex items-center gap-1.5 shadow-md shadow-red-500/10 disabled:opacity-40 cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-3 h-3 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Cập nhật ngay
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
