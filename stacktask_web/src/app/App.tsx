import { useEffect } from 'react';
import { StackPage } from '../ui/pages/StackPage';
import { useAppStore } from '../ui/store/appStore';

export function App() {
  useEffect(() => {
    const onUnload = () => {
      const url = useAppStore.getState().wallpaperObjectUrl;
      if (url) URL.revokeObjectURL(url);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);
  return <StackPage />;
}
