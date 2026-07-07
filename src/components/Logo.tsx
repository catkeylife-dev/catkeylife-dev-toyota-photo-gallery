import React, { useState } from 'react';

interface LogoProps {
  className?: string; // image height class (e.g. h-8 md:h-11)
  showText?: boolean;
  textColor?: string;
  subtextColor?: string;
  companyName?: string;
  companyLogoUrl?: string;
}

export function ToyotaHadongLogo({ 
  className = "h-[32px] md:h-[42px]", 
  showText = true, 
  textColor = "text-neutral-900", 
  subtextColor = "text-neutral-400",
  companyName = "Toyota Hà Đông",
  companyLogoUrl
}: LogoProps) {
  const [loadError, setLoadError] = useState(false);
  const resolvedLogoUrl = companyLogoUrl || "/logo-toyota-ha-dong.png";

  React.useEffect(() => {
    setLoadError(false);
  }, [resolvedLogoUrl]);

  return (
    <div className="flex items-center gap-3.5">
      {/* Toyota Contain Logo Image */}
      {!loadError && resolvedLogoUrl ? (
        <img
          src={resolvedLogoUrl}
          alt={companyName}
          onError={() => setLoadError(true)}
          referrerPolicy="no-referrer"
          className={`${className} w-auto object-contain shrink-0 max-w-[200px] block`}
        />
      ) : (
        <span className="text-sm font-black tracking-wide text-[#EB0A1E] font-sans shrink-0 uppercase">
          {companyName}
        </span>
      )}
      
      {/* Clean elegant separator and thin branding label if showText is active */}
      {showText && (
        <div 
          className="flex flex-col select-none text-left border-l pl-3"
          style={{ borderColor: 'currentColor', opacity: 0.8 }}
        >
          <span className={`text-[10px] md:text-[11px] font-bold tracking-widest leading-none ${textColor} uppercase font-sans`}>
            Photo Gallery
          </span>
          <span className={`text-[8px] tracking-wide leading-none mt-1 font-mono uppercase ${subtextColor}`}>
            Hệ thống nội bộ
          </span>
        </div>
      )}
    </div>
  );
}
