import { useNavigate } from 'react-router'
import { isStandalone, useInstallPrompt } from '../pwa.js'
import { Icon } from './icons.jsx'
import { useT } from '../i18n.jsx'

// "Install app": the browser's own prompt when it offers one (Chrome, Edge, Android), otherwise the /aplicatie page with
// the steps for this device (iPhone has no prompt, only Share -> Add to Home Screen). Round, next to the theme toggle,
// on every screen size; hidden inside the installed app.
export default function InstallButton() {
  const t = useT()
  const navigate = useNavigate()
  const [canInstall, install] = useInstallPrompt()
  if (isStandalone()) return null

  const onClick = async () => {
    if (canInstall) await install()
    else navigate('/aplicatie')
  }
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('Instaleaza aplicatia')}
      aria-label={t('Instaleaza aplicatia')}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-slate-600 ring-1 ring-slate-200 transition hover:text-indigo-600 hover:ring-indigo-300"
    >
      <Icon name="download" size={19} />
    </button>
  )
}
