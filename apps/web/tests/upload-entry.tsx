import { createRoot } from 'react-dom/client';
import { MediaPanel } from '../src/features/upload/MediaPanel.js';
import '../src/styles.css';
createRoot(document.getElementById('root')!).render(<MediaPanel projectId={new URLSearchParams(location.search).get('projectId')!}/>);
