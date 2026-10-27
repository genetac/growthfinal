import { createRoot } from 'react-dom/client';
import { mockFetch } from './mock';
import { KitConnectors } from '@/app/admin/kit-connectors';
window.fetch = mockFetch as typeof fetch;
function Preview() {
  return <div className="mm-preview"><p className="mm-banner"><b>Preview.</b> The real Module map with sample data in your browser: 61 modules, 12 business types, four sample first-page requests. Prices you set and confirmations stay in this page only.</p><KitConnectors /></div>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
