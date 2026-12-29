import { Header } from '@/components/header/header'

// Legal, about, and developer pages used to ship a shorter masthead. They now
// share the same header as Swap, Market, and the other section hosts.
export function PlainSiteHeader(props?: { trailing?: React.ReactNode }) {
  void props
  return <Header />
}
