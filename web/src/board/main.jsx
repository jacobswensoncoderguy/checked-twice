import { createRoot } from 'react-dom/client'
import './board.css'
import App from './App.jsx'
import Reader from './Reader.jsx'

const key = /^#read=([0-9a-f]{32})$/.exec(location.hash)?.[1]
createRoot(document.getElementById('root')).render(key ? <Reader linkKey={key} /> : <App />)
