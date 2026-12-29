'use client'

import { useState, type ComponentType } from 'react'
import { useTranslations } from 'next-intl'
import { GenericButton } from '@/components/generic-button'
import { Icon } from '@/components/icons'

type MenuProps = {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
}

export function GlobalMenuButton() {
  const t = useTranslations('menu')
  const [open, setOpen] = useState(false)
  const [Menu, setMenu] = useState<ComponentType<MenuProps> | null>(null)

  const openMenu = () => {
    void import('@/components/global-menu/global-menu').then(({ GlobalMenu }) => {
      setMenu(() => GlobalMenu)
      setOpen(true)
    })
  }

  return (
    <>
      <GenericButton
        size="medium"
        aria-label={t('launchApp')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="site-nav-drawer"
        icon={<Icon name="burger" />}
        onClick={openMenu}
      />
      {Menu ? <Menu isOpen={open} onOpenChange={setOpen} /> : null}
    </>
  )
}
