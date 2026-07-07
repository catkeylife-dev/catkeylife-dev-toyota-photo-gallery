import React from 'react';
import ShareViewer from './ShareViewer';

interface PublicSharePageProps {
  shareId: string;
}

export default function PublicSharePage({ shareId }: PublicSharePageProps) {
  console.log("PUBLIC SHARE PAGE LOADED", { shareId });
  return (
    <div className="bg-neutral-950 text-neutral-100 min-h-screen select-none">
      <ShareViewer 
        shareId={shareId} 
        onBackToNormal={() => {
          window.location.hash = '';
          if (window.location.pathname.includes('/share/')) {
            window.location.href = window.location.origin;
          } else {
            window.location.reload();
          }
        }} 
      />
    </div>
  );
}
