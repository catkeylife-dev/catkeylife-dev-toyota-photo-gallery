import React, { useState, useRef } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, emailToUserDocId } from '../firebase';
import { Mail, Lock, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { ToyotaHadongLogo } from './Logo';

interface LoginProps {
  onLoginSuccess: (userProfile: { 
    email: string; 
    displayName: string; 
    role: 'admin' | 'edit' | 'user'; 
    status: 'active' | 'inactive';
    phone?: string;
    isActive?: boolean;
  }) => void;
}

export default function Login({ onLoginSuccess }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ Email và Mật khẩu.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      // 1. Sign in with Firebase Auth
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const user = userCredential.user;

      if (!user || !user.email) {
        throw new Error('Không thể lấy thông tin email từ tài khoản.');
      }

      const emailLower = user.email.trim().toLowerCase();

      // Safe debug log requested in task instruction
      console.log("Logged in UID:", user.uid);
      console.log("Logged in email:", emailLower);
      console.log("Trying to read user doc:", `users/${emailLower}`);

      // 2. Look up authorization & role details straight inside Firestore `users/{emailLower}`
      const userDocRef = doc(db, 'users', emailLower);
      let userDocSnap;
      try {
        userDocSnap = await getDoc(userDocRef);
      } catch (getErr: any) {
        console.error("Error direct reading user doc:", getErr);
        const isPermissionDenied = getErr?.code === 'permission-denied' || getErr?.message?.includes('permission');
        if (isPermissionDenied) {
          throw new Error('Không có quyền đọc thông tin tài khoản. Vui lòng kiểm tra document users/{emailLower} và Firestore Rules.');
        } else {
          throw new Error(getErr.message || String(getErr));
        }
      }

      // If document doesn't exist, we can safety seed initial admin if it is cat.keylife@gmail.com
      if (!userDocSnap.exists()) {
        if (emailLower === 'cat.keylife@gmail.com') {
          console.log("Auto seeding initial admin in Firestore users collection for email:", emailLower);
          try {
            await setDoc(userDocRef, {
              email: 'cat.keylife@gmail.com',
              displayName: 'Trình',
              role: 'admin',
              isActive: true,
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
            userDocSnap = await getDoc(userDocRef);
          } catch (fsErr) {
            console.error("Auto seeding doc failed:", fsErr);
          }
        }
      }

      if (!userDocSnap.exists()) {
        await auth.signOut();
        setErrorMsg('Tài khoản chưa được cấp quyền sử dụng hệ thống.');
        setLoading(false);
        passwordRef.current?.focus();
        return;
      }

      const userData = userDocSnap.data();
      const isActive = userData.isActive === true;
      const isStatusActive = userData.status === 'active';
      const role = userData.role;
      const displayName = userData.displayName || user.email.split('@')[0];

      if (!isActive || !isStatusActive) {
        await auth.signOut();
        setErrorMsg('Tài khoản chưa được kích hoạt.');
        setLoading(false);
        passwordRef.current?.focus();
        return;
      }

      // Valid roles: admin, edit, user
      const validRoles = ['admin', 'edit', 'user'];
      if (!role || !validRoles.includes(role)) {
        await auth.signOut();
        setErrorMsg('Tài khoản chưa được phân quyền phù hợp.');
        setLoading(false);
        passwordRef.current?.focus();
        return;
      }

      // 3. User is valid and active, trigger success callback
      const userPhone = userData.phone || userData.phoneNumber || userData.zalo || userData.zaloPhone || userData.mobile || '';
      onLoginSuccess({
        email: user.email,
        displayName,
        role: role as any,
        status: 'active',
        phone: userPhone,
        isActive: isActive
      });

    } catch (err: any) {
      const code = err.code || '';
      const isExpectedAuthError = [
        'auth/user-not-found',
        'auth/wrong-password',
        'auth/invalid-credential',
        'auth/too-many-requests',
        'auth/invalid-email'
      ].includes(code);

      if (isExpectedAuthError) {
        console.warn('Lỗi quy trình đăng nhập (người dùng nhập sai):', code || err.message);
      } else {
        console.error('Lỗi quy trình đăng nhập:', err);
      }
      
      if (err.message && err.message.includes('quyền đọc thông tin tài khoản')) {
        setErrorMsg(err.message);
      } else if (err.message && err.message.includes('chưa được cấp quyền sử dụng hệ thống')) {
        setErrorMsg(err.message);
      } else if (code === 'auth/user-not-found') {
        setErrorMsg('Tài khoản không tồn tại.');
      } else if (code === 'auth/wrong-password') {
        setErrorMsg('Mật khẩu chưa đúng.');
      } else if (code === 'auth/invalid-credential') {
        setErrorMsg('Email hoặc mật khẩu chưa đúng.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('Email không hợp lệ.');
      } else {
        setErrorMsg(`Không thể đăng nhập: ${err.message || String(err)}`);
      }
      passwordRef.current?.focus();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col justify-center items-center px-4 relative overflow-hidden font-sans">
      
      {/* Decorative luxury abstract background shapes */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#EB0A1E]/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-neutral-900/40 rounded-full blur-[140px] pointer-events-none" />

      <div className="w-full max-w-md z-10 space-y-8">
        
        {/* Brand identity area */}
        <div className="text-center space-y-3 flex flex-col items-center">
          <ToyotaHadongLogo className="h-14 md:h-18" showText={false} />
          <div className="space-y-1 mt-2">
            <h1 className="text-3xl font-extrabold text-white tracking-tight">Toyota Hà Đông Photo Gallery</h1>
            <p className="text-xs text-neutral-400 font-medium">
              Hệ thống thư viện ảnh xe và phụ kiện dành cho Tư vấn bán hàng và bộ phận Phụ kiện Toyota Hà Đông.
            </p>
          </div>
        </div>

        {/* Card housing login forms */}
        <div className="bg-neutral-900/80 border border-neutral-800/80 rounded-2xl p-8 backdrop-blur-md shadow-2xl relative">
          <div className="absolute top-0 left-12 right-12 h-[1px] bg-gradient-to-r from-transparent via-[#EB0A1E]/50 to-transparent" />
          
          <h2 className="text-sm font-semibold text-neutral-300 mb-6 uppercase tracking-wider font-mono text-center">
            Đăng nhập tài khoản nội bộ
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Error notifications */}
            {errorMsg && (
              <div className="p-3.5 bg-rose-950/40 border border-rose-900/40 text-rose-300 text-xs rounded-lg flex items-start gap-2.5 animate-fade-in">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{errorMsg}</p>
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-mono text-neutral-400 font-bold uppercase tracking-wider">
                Địa chỉ Email 
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@toyotahadong.com"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-xl pl-11 pr-4 py-3 text-xs text-white placeholder-neutral-600 outline-none transition-all"
                  required
                  autoFocus
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-mono text-neutral-400 font-bold uppercase tracking-wider">
                  Mật khẩu
                </label>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-neutral-950 border border-neutral-800 focus:border-[#EB0A1E] focus:ring-1 focus:ring-[#EB0A1E] rounded-xl pl-11 pr-11 py-3 text-xs text-white placeholder-neutral-600 outline-none transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-neutral-500 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Action Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 bg-[#EB0A1E] hover:bg-[#ff1e32] disabled:bg-[#EB0A1E]/50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all shadow-lg active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    Đang đăng nhập...
                  </>
                ) : (
                  'Đăng nhập'
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Outer Help Tip Footer */}
        <p className="text-center text-[10px] text-neutral-600 font-mono">
          Công ty TNHH Toyota Hà Đông · Toyota Hà Đông Photo Gallery
        </p>
      </div>
    </div>
  );
}
