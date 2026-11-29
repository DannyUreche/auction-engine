import { useNavigate } from 'react-router'
import { isStandalone, useInstallPrompt } from '../pwa.js'
import { Icon } from './icons.jsx'
import { useT } from '../i18n.jsx'

// "Install app": the browser's own prompt when it offers one (Chrome, Edge, Android), otherwise the /aplicatie page with
// the steps for this device (iPhone has no prompt, only Share -> Add to Home Screen). Hidden inside the installed app.
// labeled: a pill with text (phone navigation row) instead of the round icon (header)
export default function InstallButton({ labeled = false }) {
  const t = useT()
  const navigate = useNavigate()
  const [canInstall, install] = useInstallPrompt()
  if (isStandalone()) return null

  const onClick = async () => {
    if (canInstall) await install()
    else navigate('/aplicatie')
  }
  if (labeled) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-indigo-500"
      >
        <Icon name="download" size={16} mono /> {t('Aplicatia')}
      </button>
    )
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
