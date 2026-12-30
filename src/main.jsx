import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import TrialBanner from './components/TrialBanner'
import { IS_TRIAL } from './config/trialMode'

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        {IS_TRIAL && <TrialBanner />}
        <App />
    </React.StrictMode>,
)
