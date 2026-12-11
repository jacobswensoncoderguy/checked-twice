import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { start } from './store'
import SEED from './seed.json'
/* ?demo shows a sample list with nothing saved, for previews and review. */
start(/[?&]demo\b/.test(location.search) ? SEED : null)
const go = () => createRoot(document.getElementById('root')).render(<App />)
document.getElementById('root') ? go() : addEventListener('DOMContentLoaded', go)
