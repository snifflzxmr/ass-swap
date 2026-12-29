import { Footer } from '@/components/footer/footer'
import { Header } from '@/components/header/header'
import { SocialShell } from '@/components/social/shell'
import { socialLayoutMetadata } from '@/lib/social/metadata'

export function generateMetadata() {
  return socialLayoutMetadata()
}
export const dynamic = 'force-dynamic'

export default function SocialLayout({ children }: { children: React.ReactNode }) {
  return (
    <main lang="en" className="bg-body min-h-screen">
      <Header />
      <SocialShell>{children}</SocialShell>
      <Footer />
    </main>
  )
}
