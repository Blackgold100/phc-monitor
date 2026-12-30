import { createRoot } from 'react-dom/client';
import '@fontsource-variable/public-sans/wght.css';
import './style.css';
import { App } from './App';
import { boot } from './store';
void boot();
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
createRoot(document.getElementById('root')!).render(<App />);
