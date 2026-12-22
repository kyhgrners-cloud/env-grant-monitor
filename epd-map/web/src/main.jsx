import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/500.css';
import '@fontsource/ibm-plex-sans-kr/600.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import './epd.css';
import './dash.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
