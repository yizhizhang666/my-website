import { useEffect, useState } from 'react'

export type AppPage = 'extract' | 'history'

function currentPage(): AppPage {
  return window.location.hash === '#history' ? 'history' : 'extract'
}

export function usePageNavigation() {
  const [route, setRoute] = useState<{ page: AppPage; scrollTo?: string }>(() => ({ page: currentPage() }))

  useEffect(() => {
    const update = () => setRoute({ page: currentPage(), scrollTo: 'app-top' })
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => {
      window.removeEventListener('hashchange', update)
      window.removeEventListener('popstate', update)
    }
  }, [])

  useEffect(() => {
    if (route.scrollTo) document.getElementById(route.scrollTo)?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [route])

  function navigate(page: AppPage, scrollTo = 'app-top') {
    const hash = `#${page}`
    if (window.location.hash !== hash) window.history.pushState(null, '', hash)
    setRoute({ page, scrollTo })
  }

  return { page: route.page, navigate }
}
