import { createRoot } from 'react-dom/client'
import { checkHealth } from './health'

const root = createRoot(document.getElementById('root')!)
root.render(<p>Checking Fineprint API…</p>)
void checkHealth().then(ok => {
  root.render(<p role="status">Fineprint API {ok ? 'connected' : 'unavailable'}</p>)
})
