import { useSyncExternalStore } from 'react';
const read = () => location.hash.replace(/^#\/?/, '');
export const useRoute = () => useSyncExternalStore(f => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, read).split('/');
export const go = (p: string) => { location.hash = '#/' + p; };
