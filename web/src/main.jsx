import { createRoot } from 'react-dom/client'
import './index.css'
import './clean.css'
import './tour.js'
import App from './App'
import { start } from './store'
import { initAI } from './services'
import SEED from './seed.json'
/* ?demo shows a sample list with nothing saved, for previews and review. */
if (import.meta.env.MODE === 'family') document.title = "Boys' Gift Checklist"
start(/[?&]demo\b/.test(location.search) ? SEED : null); initAI()
const go = () => createRoot(document.getElementById('root')).render(<App />)
document.getElementById('root') ? go() : addEventListener('DOMContentLoaded', go)
