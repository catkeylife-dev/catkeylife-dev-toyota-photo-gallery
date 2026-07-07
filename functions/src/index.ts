import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";

admin.initializeApp();

/**
 * Cloud Function: deleteUserAccount
 * Tiêu hủy an toàn tài khoản người dùng, đồng bộ xóa khỏi Firebase Authentication và Firestore,
 * đồng thời bảo tồn toàn bộ lịch sử ảnh/album/share link và lưu lại bản ghi archive.
 */
export const deleteUserAccount = onCall(async (request) => {
  // 1. Xác thực người thực hiện lệnh (Caller Auth check)
  if (!request.auth) {
    throw new HttpsError(
      "unauthenticated",
      "Yêu cầu chưa được xác thực. Vui lòng đăng nhập tài khoản Admin."
    );
  }

  const callerUid = request.auth.uid;
  const callerEmail = request.auth.token.email;

  if (!callerEmail) {
    throw new HttpsError(
      "unauthenticated",
      "Không thể xác minh địa chỉ email của người gửi yêu cầu."
    );
  }

  const db = admin.firestore();

  // 2. Tải thông tin vai trò để đảm bảo caller có role = admin
  const callerDocId = callerEmail.trim().toLowerCase();
  const callerDoc = await db.collection("users").doc(callerDocId).get();

  if (!callerDoc.exists) {
    throw new HttpsError(
      "permission-denied",
      "Không tìm thấy hồ sơ người dùng của bạn trên cơ sở dữ liệu."
    );
  }

  const callerData = callerDoc.data();
  if (!callerData || callerData.role !== "admin" || callerData.isActive !== true || callerData.status !== "active") {
    throw new HttpsError(
      "permission-denied",
      "Quyền truy cập bị từ chối. Chỉ quản trị viên (Admin) hoạt động mới được phép thực hiện chức năng này."
    );
  }

  // 3. Nhận diện và xác thực dữ liệu đầu vào
  const { targetUserEmail, confirmationEmail } = request.data as {
    targetUserEmail?: string;
    confirmationEmail?: string;
  };

  if (!targetUserEmail || !confirmationEmail) {
    throw new HttpsError(
      "invalid-argument",
      "Thiếu thông tin tài khoản cần xóa hoặc email xác nhận."
    );
  }

  const targetEmailLower = targetUserEmail.trim().toLowerCase();
  const confirmationEmailLower = confirmationEmail.trim().toLowerCase();

  if (targetEmailLower !== confirmationEmailLower) {
    throw new HttpsError(
      "invalid-argument",
      "Email xác nhận nhập trực tiếp không trùng khớp với tài khoản cần xóa."
    );
  }

  // 4. Ngăn chặn tự xóa tài khoản của chính mình (Self-deletion prevention)
  if (targetEmailLower === callerEmail.trim().toLowerCase()) {
    throw new HttpsError(
      "invalid-argument",
      "Không thể tự xóa tài khoản quản trị viên của chính mình đang đăng nhập."
    );
  }

  // 5. Kiểm tra sự tồn tại của tài khoản đích trong Firestore
  const targetDocRef = db.collection("users").doc(targetEmailLower);
  const targetDocSnap = await targetDocRef.get();

  if (!targetDocSnap.exists) {
    throw new HttpsError(
      "not-found",
      `Không tìm thấy tài khoản người dùng email ${targetUserEmail} trong hệ thống.`
    );
  }

  const targetData = targetDocSnap.data();
  if (!targetData) {
    throw new HttpsError(
      "internal",
      "Dữ liệu hồ sơ của tài khoản cần xóa không hợp lệ."
    );
  }

  // 6. Ngăn chặn xóa tài khoản Admin active cuối cùng trong hệ thống
  if (targetData.role === "admin") {
    const adminQuerySnap = await db
      .collection("users")
      .where("role", "==", "admin")
      .get();
    
    let activeAdminCount = 0;
    adminQuerySnap.forEach((doc) => {
      const u = doc.data();
      if (
        u &&
        u.status === "active" &&
        u.isActive === true &&
        u.email?.trim().toLowerCase() !== targetEmailLower &&
        u.pendingDeletion !== true
      ) {
        activeAdminCount++;
      }
    });

    if (activeAdminCount === 0) {
      throw new HttpsError(
        "failed-precondition",
        "Không thể xóa tài khoản. Hệ thống yêu cầu phải giữ lại ít nhất một Admin hoạt động."
      );
    }
  }

  // 7. Khóa tài khoản đích ngay lập tức trong Firestore (Account Locking step)
  await targetDocRef.update({
    status: "inactive",
    isActive: false,
    pendingDeletion: true,
    pendingDeletionAt: admin.firestore.FieldValue.serverTimestamp(),
    pendingDeletionBy: callerEmail
  });

  // 8. Thống kê dữ liệu liên kết trước khi thực hiện xóa
  let imageCount = 0;
  let albumCount = 0;
  let shareCount = 0;

  try {
    const [imagesSnap1, imagesSnap2, imagesSnap3, albumsSnap, sharesSnap] = await Promise.all([
      db.collection("images").where("uploadedBy", "==", targetEmailLower).get(),
      db.collection("images").where("uploadedByEmail", "==", targetUserEmail).get(),
      db.collection("images").where("createdByEmail", "==", targetUserEmail).get(),
      db.collection("albums").where("createdByEmail", "==", targetUserEmail).get(),
      db.collection("sharedCollections").where("createdByEmail", "==", targetUserEmail).get()
    ]);

    // Hợp nhất các bản ghi ảnh để tránh đếm trùng lắp
    const imageIds = new Set<string>();
    imagesSnap1.forEach(doc => imageIds.add(doc.id));
    imagesSnap2.forEach(doc => imageIds.add(doc.id));
    imagesSnap3.forEach(doc => imageIds.add(doc.id));
    
    imageCount = imageIds.size;
    albumCount = albumsSnap.size;
    shareCount = sharesSnap.size;
  } catch (countErr) {
    console.warn("Lỗi thống kê dữ liệu liên quan từ các collection:", countErr);
  }

  // 9. Lấy UID Auth của tài khoản từ email đăng nhập
  let targetUid = "";
  try {
    const authUser = await admin.auth().getUserByEmail(targetUserEmail);
    targetUid = authUser.uid;
  } catch (authErr: any) {
    console.warn("Không tìm thấy tài khoản Firebase Auth trùng email. Có thể chỉ có Document Firestore:", authErr);
  }

  // 10. Ghi nhận thông tin phân quyền và chuyển hồ sơ sang collection `deletedUsers`
  const archiveId = `del_${targetUid || targetEmailLower.replace(/[^a-z0-9]/g, "_")}_${Date.now()}`;
  const archivePayload = {
    originalUid: targetUid || "",
    originalUserDocId: targetEmailLower,
    email: targetData.email || targetUserEmail,
    displayName: targetData.displayName || "",
    phone: targetData.phone || targetData.phoneNumber || "",
    role: targetData.role || "user",
    companyId: targetData.companyId || "",
    companyCode: targetData.companyCode || "",
    companyName: targetData.companyName || "",
    statusBeforeDeletion: targetData.status || "active",
    isActiveBeforeDeletion: targetData.isActive !== false,
    deletedAt: admin.firestore.FieldValue.serverTimestamp(),
    deletedByUid: callerUid,
    deletedByEmail: callerEmail,
    imageCount: imageCount,
    albumCount: albumCount,
    shareCount: shareCount,
    reason: "Admin deleted account",
    source: "Toyota Photo Gallery",
    originalProfile: targetData
  };

  await db.collection("deletedUsers").doc(archiveId).set(archivePayload);

  // 11. Xóa Firebase Authentication của tài khoản đích
  if (targetUid) {
    try {
      await admin.auth().deleteUser(targetUid);
    } catch (delAuthErr: any) {
      console.error("Lỗi xóa tài khoản đăng nhập Firebase Auth:", delAuthErr);
      throw new HttpsError(
        "internal",
        "Có lỗi xảy ra khi yêu cầu gỡ bỏ tài khoản đăng nhập (Auth). Hồ sơ chưa bị xóa hoàn toàn."
      );
    }
  }

  // 12. Xóa document của user khỏi collection `users` Firestore
  try {
    await targetDocRef.delete();
  } catch (delDocErr: any) {
    console.error("Lỗi xóa document user cuối cùng:", delDocErr);
    throw new HttpsError(
      "internal",
      "Auth đã được gỡ, dữ liệu đã lưu trữ lịch sử, nhưng gặp sự cố khi dọn dẹp Document người dùng. Vui lòng hỗ trợ gỡ thủ công."
    );
  }

  return {
    success: true,
    message: `Tài khoản ${targetUserEmail} đã được xóa hoàn toàn và dọn dẹp an toàn.`,
    archiveId: archiveId,
    imageCount,
    albumCount,
    shareCount
  };
});
