import { Vehicle, Album, VehicleImage } from './types';

/**
 * MOCK DATA CHO TOYOTA PHOTO GALLERY
 * Mô phỏng cấu trúc cơ sở dữ liệu Cloud Firestore.
 * Sau này có thể dễ dàng thay thế bằng các câu truy vấn thực tế từ Firebase SDK.
 */

// 1. DANH SÁCH XE MẪU (Collection: vehicles)
export const vehicles: Vehicle[] = [
  {
    id: 'toyota-vios',
    name: 'Toyota Vios',
    category: 'Sedan',
    coverImageUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 1,
    priceRange: '479 - 592 Triệu VNĐ',
    description: 'Mẫu sedan quốc dân bền bỉ, tiết kiệm nhiên liệu tối ưu và tối ưu chi phí vận hành cho mọi gia đình Việt.'
  },
  {
    id: 'toyota-camry',
    name: 'Toyota Camry',
    category: 'Sedan',
    coverImageUrl: 'https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 2,
    priceRange: '1.105 - 1.495 Tỷ VNĐ',
    description: 'Biểu tượng của sự thành đạt, đẳng cấp doanh nhân với công nghệ vận hành Hybrid tiên tiến và an toàn Toyota Safety Sense vượt trội.'
  },
  {
    id: 'toyota-corolla-cross',
    name: 'Toyota Corolla Cross',
    category: 'SUV',
    coverImageUrl: 'https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 3,
    priceRange: '760 - 955 Triệu VNĐ',
    description: 'Dòng xe SUV đô thị thời thượng kiến tạo xu hướng với khối động cơ tự sạc Hybrid thân thiện môi trường và khung gầm TNGA đỉnh cao.'
  },
  {
    id: 'toyota-yaris-cross',
    name: 'Toyota Yaris Cross',
    category: 'SUV',
    coverImageUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=800&auto=format&fit=crop', // Standard premium image
    status: 'active',
    displayOrder: 4,
    priceRange: '650 - 765 Triệu VNĐ',
    description: 'Trẻ trung, năng động, ngập tràn trang bị an toàn hiện đại cùng nội thất tinh xảo mang phong thái dẫn đầu phân khúc B-SUV.'
  },
  {
    id: 'toyota-fortuner',
    name: 'Toyota Fortuner',
    category: 'SUV',
    coverImageUrl: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 5,
    priceRange: '1.026 - 1.350 Tỷ VNĐ',
    description: 'Bản lĩnh chinh phục mọi địa hình vượt trội, không gian 7 chỗ rộng lớn lý tưởng cho cả kinh doanh lẫn gia đình dã ngoại.'
  },
  {
    id: 'toyota-innova-cross',
    name: 'Toyota Innova Cross',
    category: 'MPV',
    coverImageUrl: 'https://images.unsplash.com/photo-1616422285623-13ff0162193c?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 6,
    priceRange: '810 - 990 Triệu VNĐ',
    description: 'Thoát xác ngoạn mục thành mẫu MPV pha SUV sang chảnh với cấu hình ghế thương gia hạng nhất và cửa sổ trời toàn cảnh.'
  },
  {
    id: 'toyota-veloz-cross',
    name: 'Toyota Veloz Cross',
    category: 'MPV',
    coverImageUrl: 'https://images.unsplash.com/photo-1617788138017-80ad40651399?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 7,
    priceRange: '638 - 660 Triệu VNĐ',
    description: 'Sự giao thoa hoàn hảo giữa thiết kế SUV cá tính cùng sự đa dụng vượt trội của MPV đô thị thông minh chuẩn Toyota.'
  },
  {
    id: 'toyota-raize',
    name: 'Toyota Raize',
    category: 'SUV',
    coverImageUrl: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 8,
    priceRange: '498 Triệu VNĐ',
    description: 'Mẫu SUV cỡ nhỏ năng động dành cho các khách hàng trẻ lần đầu mua xe, yêu năng lượng, màu sắc cá tính.'
  },
  {
    id: 'toyota-hilux',
    name: 'Toyota Hilux',
    category: 'Bán tải',
    coverImageUrl: 'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 9,
    priceRange: '668 - 999 Triệu VNĐ',
    description: 'Huyền thoại bán tải bất diệt bền bỉ nhất thế giới. Vừa là cỗ máy tải hàng mạnh mẽ vừa thời trang cá tính.'
  },
  {
    id: 'toyota-land-cruiser-prado',
    name: 'Toyota Land Cruiser Prado',
    category: 'SUV',
    coverImageUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=1200&auto=format&fit=crop',
    status: 'active',
    displayOrder: 10,
    priceRange: '2.628 Tỷ VNĐ',
    description: 'SUV địa hình cao cấp kế thừa trọn vẹn tinh hoa dòng họ Land Cruiser danh tiếng thế giới, chinh phục mọi giới hạn.'
  }
];

// 2. PHÂN LOẠI ALBUM MẪU SẴN CÓ CHO TỪNG XE (Collection: albums)
export const albums: Album[] = [];

// Hãy sinh album mẫu tự động cho tất cả 10 xe để đảm bảo tính nhất quán và hoàn hảo
const albumNamesCar = [
  { name: 'Ngoại thất', key: 'exterior' },
  { name: 'Nội thất', key: 'interior' },
  { name: 'Màu trắng', key: 'white' },
  { name: 'Màu đen', key: 'black' },
  { name: 'Màu đỏ', key: 'red' },
  { name: 'Khoang lái', key: 'cockpit' },
  { name: 'Hàng ghế sau', key: 'rear' },
  { name: 'Ảnh bàn giao', key: 'handover' }
];

const albumNamesAcc = [
  { name: 'Ghế da', key: 'leather_seats' },
  { name: 'Camera hành trình', key: 'dash_cam' },
  { name: 'Thảm sàn', key: 'floor_mats' },
  { name: 'Phim cách nhiệt', key: 'tint_film' },
  { name: 'Bậc bước chân', key: 'side_steps' },
  { name: 'Tay nắm cửa', key: 'handle_covers' },
  { name: 'Cốp điện', key: 'electric_tailgate' },
  { name: 'Camera 360', key: 'camera_360' }
];

// Seed cover images for each type to make UI super clean and uniform
const uiCovers = {
  exterior: 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?q=80&w=400&auto=format&fit=crop',
  interior: 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=400&auto=format&fit=crop',
  white: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=400&auto=format&fit=crop',
  black: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=400&auto=format&fit=crop',
  red: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=400&auto=format&fit=crop',
  cockpit: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=400&auto=format&fit=crop',
  rear: 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?q=80&w=400&auto=format&fit=crop',
  handover: 'https://images.unsplash.com/photo-1517524206127-48bbd363f3d7?q=80&w=400&auto=format&fit=crop',
  
  leather_seats: 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=400&auto=format&fit=crop',
  dash_cam: 'https://images.unsplash.com/photo-1508962914676-134849a727f0?q=80&w=400&auto=format&fit=crop',
  floor_mats: 'https://images.unsplash.com/photo-1600706432502-75a0e2b3b994?q=80&w=400&auto=format&fit=crop',
  tint_film: 'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?q=80&w=400&auto=format&fit=crop',
  side_steps: 'https://images.unsplash.com/photo-1616422285623-13ff0162193c?q=80&w=400&auto=format&fit=crop',
  handle_covers: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?q=80&w=400&auto=format&fit=crop',
  electric_tailgate: 'https://images.unsplash.com/photo-1603584173870-7f23fdae1b7a?q=80&w=400&auto=format&fit=crop',
  camera_360: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?q=80&w=400&auto=format&fit=crop'
};

vehicles.forEach(vehicle => {
  // Add 8 car image albums
  albumNamesCar.forEach((item, index) => {
    albums.push({
      id: `album-${vehicle.id}-${item.key}`,
      vehicleId: vehicle.id,
      catalogType: 'car_images',
      name: item.name,
      description: `Hình ảnh bộ sưu tập mẫu ${item.name} của ${vehicle.name}`,
      coverImageUrl: uiCovers[item.key as keyof typeof uiCovers] || vehicle.coverImageUrl,
      displayOrder: index + 1,
      status: 'active'
    });
  });

  // Add 8 accessories albums
  albumNamesAcc.forEach((item, index) => {
    albums.push({
      id: `album-${vehicle.id}-${item.key}`,
      vehicleId: vehicle.id,
      catalogType: 'accessory_images',
      name: item.name,
      description: `Hình ảnh phụ kiện ${item.name} lắp đặt trên ${vehicle.name}`,
      coverImageUrl: uiCovers[item.key as keyof typeof uiCovers],
      displayOrder: index + 1,
      status: 'active'
    });
  });
});

// 3. DANH SÁCH TOÀN BỘ HÌNH ẢNH CHI TIẾT (Collection: images)
export const images: VehicleImage[] = [];

// Seed photos for all vehicles dynamically with premium resources to avoid Mercedes/BMW branding
const photoPresets = [
  {
    key: 'exterior',
    title: 'Ngoại thất mạnh mẽ và sang trọng',
    url: 'https://images.unsplash.com/photo-1605559424843-9e4c228bf1c2?q=80&w=800&auto=format&fit=crop',
    tags: ['ngoại thất', 'showroom', 'lazang', 'gương']
  },
  {
    key: 'interior',
    title: 'Nội thất bọc da cao cấp phối màu tinh tế',
    url: 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=800&auto=format&fit=crop',
    tags: ['nội thất', 'ghế da', 'trang trí']
  },
  {
    key: 'cockpit',
    title: 'Khoang lái thông minh, hỗ trợ đa chức năng',
    url: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=800&auto=format&fit=crop',
    tags: ['khoang lái', 'vô lăng', 'taplo', 'màn hình']
  },
  {
    key: 'rear',
    title: 'Hàng ghế sau rộng rãi, thoải mái tối đa',
    url: 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?q=80&w=800&auto=format&fit=crop',
    tags: ['hàng ghế sau', 'không gian', 'bệ tỳ tay']
  },
  {
    key: 'white',
    title: 'Phiên bản màu Trắng Ngọc Trai sang trọng và lịch lãm',
    url: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?q=80&w=800&auto=format&fit=crop',
    tags: ['màu trắng', 'ngoại thất', 'màu sắc']
  },
  {
    key: 'black',
    title: 'Phiên bản màu Đen quyền lực, cuốn hút từ góc nhìn',
    url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?q=80&w=800&auto=format&fit=crop',
    tags: ['màu đen', 'ngoại thất', 'màu sắc']
  },
  {
    key: 'red',
    title: 'Phiên bản màu Đỏ thể thao mạnh mẽ, nổi bật cá tính',
    url: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=800&auto=format&fit=crop',
    tags: ['màu đỏ', 'ngoại thất', 'màu sắc']
  },
  {
    key: 'handover',
    title: 'Khoảnh khắc bàn giao xe rạng rỡ cho quý khách hàng',
    url: 'https://images.unsplash.com/photo-1517524206127-48bbd363f3d7?q=80&w=800&auto=format&fit=crop',
    tags: ['bàn giao', 'showroom', 'kỷ niệm', 'khách hàng']
  },
  {
    key: 'showroom',
    title: 'Không gian chuẩn 3S Toyota trưng bày xe nổi bật',
    url: 'https://images.unsplash.com/photo-1562141989-c5c79ac1576e?q=80&w=800&auto=format&fit=crop',
    tags: ['showroom', 'trưng bày', 'đại lý', 'ưu đãi']
  }
];

const accessoryPresets = [
  {
    key: 'leather_seats',
    title: 'Gói bọc da Nappa cao cấp dập chìm hoa văn sang trọng',
    url: 'https://images.unsplash.com/photo-1563720223185-11003d516935?q=80&w=800&auto=format&fit=crop',
    tags: ['ghế da', 'nội thất', 'phụ kiện']
  },
  {
    key: 'dash_cam',
    title: 'Camera hành trình 4K thế hệ mới ghi hình kép thông minh',
    url: 'https://images.unsplash.com/photo-1508962914676-134849a727f0?q=80&w=800&auto=format&fit=crop',
    tags: ['camera hành trình', 'an toàn', 'phụ kiện']
  },
  {
    key: 'floor_mats',
    title: 'Thảm lót sàn cao su đúc nguyên khối 3D bảo vệ sạch sẽ',
    url: 'https://images.unsplash.com/photo-1600706432502-75a0e2b3b994?q=80&w=800&auto=format&fit=crop',
    tags: ['thảm sàn', 'nội thất', 'phụ kiện']
  },
  {
    key: 'tint_film',
    title: 'Dán phim cách nhiệt nano gốm cản 99% tia cực tím UV và IR',
    url: 'https://images.unsplash.com/photo-1507136566006-cfc505b114fc?q=80&w=800&auto=format&fit=crop',
    tags: ['phim cách nhiệt', 'bảo vệ', 'phụ kiện']
  },
  {
    key: 'side_steps',
    title: 'Bậc bước chân chịu lực mạ nhôm phay xước chống trượt',
    url: 'https://images.unsplash.com/photo-1616422285623-13ff0162193c?q=80&w=800&auto=format&fit=crop',
    tags: ['bậc bước chân', 'ngoại thất', 'phụ kiện']
  },
  {
    key: 'handle_covers',
    title: 'Ốp chống xước hõm tay nắm cửa mạ chrome sáng gương',
    url: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?q=80&w=800&auto=format&fit=crop',
    tags: ['tay nắm cửa', 'ngoại thất', 'phụ kiện']
  },
  {
    key: 'electric_tailgate',
    title: 'Ty cốp điện đóng mở tự động chống kẹt thông minh',
    url: 'https://images.unsplash.com/photo-1603584173870-7f23fdae1b7a?q=80&w=800&auto=format&fit=crop',
    tags: ['cốp điện', 'ngoại thất', 'phụ kiện']
  },
  {
    key: 'camera_360',
    title: 'Hệ thống camera 360 toàn cảnh hiển thị 3D sắc nét đa hướng',
    url: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?q=80&w=800&auto=format&fit=crop',
    tags: ['camera 360', 'an toàn', 'phụ kiện']
  }
];

// Seed images for all vehicles
vehicles.forEach(vehicle => {
  // Let's create car images representing different folders/albums
  photoPresets.forEach((p, idx) => {
    // Determine proper albumId
    const albumKey = p.key === 'exterior' || p.key === 'showroom' ? 'exterior'
                   : p.key === 'interior' || p.key === 'cockpit' || p.key === 'rear' ? 'interior'
                   : p.key; // values like white, black, red, handover
    
    const albumId = `album-${vehicle.id}-${albumKey}`;
    // If we have distinct templates like cockpit we can map it to its own album or share it
    const secondaryAlbumId = p.key === 'cockpit' ? `album-${vehicle.id}-cockpit` 
                           : p.key === 'rear' ? `album-${vehicle.id}-rear`
                           : p.key === 'showroom' ? `album-${vehicle.id}-handover`
                           : '';

    const associatedAlbums = [`album-${vehicle.id}-${albumKey}`];
    if (secondaryAlbumId) {
      associatedAlbums.push(secondaryAlbumId);
    }

    images.push({
      id: `img-${vehicle.id}-${p.key}-${idx}`,
      vehicleId: vehicle.id,
      catalogType: 'car_images',
      albumIds: associatedAlbums,
      title: `${vehicle.name} - ${p.title}`,
      imageUrl: p.url,
      thumbnailUrl: p.url,
      tags: [...p.tags, vehicle.name.toLowerCase()],
      color: p.key === 'white' ? 'Trắng' : p.key === 'black' ? 'Đen' : p.key === 'red' ? 'Đỏ' : '',
      version: 'Cao cấp',
      note: 'Ảnh tài liệu trực quan hỗ trợ tư vấn xe thực tế.',
      status: 'approved',
      visibility: 'internal',
      createdAt: '2026-05-24T00:00:00Z',
      updatedAt: '2026-05-24T00:00:00Z'
    });
  });

  // Let's create accessory images
  accessoryPresets.forEach((acc, idx) => {
    const albumId = `album-${vehicle.id}-${acc.key}`;
    images.push({
      id: `img-${vehicle.id}-${acc.key}-${idx}`,
      vehicleId: vehicle.id,
      catalogType: 'accessory_images',
      albumIds: [albumId],
      title: `${vehicle.name} lắp ${acc.title.toLowerCase()}`,
      imageUrl: acc.url,
      thumbnailUrl: acc.url,
      tags: [...acc.tags, vehicle.name.toLowerCase(), 'chính hãng'],
      color: '',
      version: 'Toyota Genuine Accessories',
      note: 'Phụ kiện chính hãng bảo hành 12-24 tháng lắp đặt thực tế.',
      status: 'approved',
      visibility: 'internal',
      createdAt: '2026-05-24T00:00:00Z',
      updatedAt: '2026-05-24T00:00:00Z'
    });
  });
});

// Flat newly added images across all cars to show on Homepage updated for matching Firestore structure
export const newlyAddedPhotos: VehicleImage[] = images.filter(img => 
  img.id.includes('handover') || img.id.includes('camera_360') || img.id.includes('cockpit')
).slice(0, 6);

// Simulating database users just in case
export const simulatedUsers = [
  { id: 'sales_01', name: 'Nguyễn Văn Nam', role: 'Sales Consultant', email: 'nam.toyota@gmail.com' },
  { id: 'admin_01', name: 'Trần Thị Mai', role: 'Administrator', email: 'mai.toyota@gmail.com' }
];
