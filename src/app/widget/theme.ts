export const WIDGET_MESSAGE_SOURCE = 'thorchain-widget'

export type WidgetTheme = 'light' | 'dark' | 'system'

export const parseWidgetTheme = (value: string | string[] | undefined): WidgetTheme | undefined =>
  value === 'light' || value === 'dark' || value === 'system' ? value : undefined

// The widget iframe is same-origin with the site, so next-themes must not use
// the site key `theme`. This key stays inside the embed.
export const WIDGET_THEME_STORAGE_KEY = 'widget-theme'

// Runs after the root theme script and before the first paint. The site no longer
// has a light theme, so an embed always paints the Monero theme. Do not write
// localStorage `theme` or the shared theme cookie.
export const widgetThemeScript = (theme: WidgetTheme) => `(function(t){try{
var e=document.documentElement
e.classList.remove('light','dark','plasma','tor','monero','cannabis','psilocybin')
e.classList.add('monero')
e.style.colorScheme='dark'
}catch(e){}})(${JSON.stringify(theme)})`
