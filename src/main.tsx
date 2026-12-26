import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@lichess-org/chessground/assets/chessground.base.css'
import './style.css'
import { pieceCSS } from './pieces'
import { App } from './App'

const style = document.createElement('style')
style.textContent = pieceCSS
document.head.appendChild(style)
createRoot(document.getElementById('root')!).render(<App />)
