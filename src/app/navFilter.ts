import { createStore } from '@/lib/store';
import type { FileInfo } from '@/registry';

/** The file the sidebar is narrowed to after a drop on the home page. Memory only; null shows every task. */
const store = createStore<FileInfo | null>(null);
export const setNavFile = (f: FileInfo | null) => store.set(f);
export const useNavFile = () => store.use((s) => s);
