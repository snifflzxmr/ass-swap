import { socialShareMetadata } from '@/lib/social/metadata'

export const metadata = socialShareMetadata({
  title: 'Leprechaun Social rules',
  description: 'What is banned on Leprechaun Social, and how moderators handle reports.',
  path: '/social/rules'
})

export default function RulesPage() {
  return (
    <article className="social-panel prose">
      <h2>Leprechaun Social rules</h2>
      <p>This is an anonymous, PGP-only network. Moderators remove illegal content and banned accounts.</p>
      <h3>Banned</h3>
      <ul>
        <li>Illegal content of any kind.</li>
        <li>Child sexual abuse material (CSAM) and any sexual content involving minors.</li>
        <li>Doxxing, including posting someone else’s private information.</li>
        <li>Spam, scams, and automated flooding.</li>
      </ul>
      <h3>Moderation</h3>
      <p>
        Use the report button on a post or profile. Moderators can delete posts and ban accounts. The site owner handle is <code>snifflz</code>.
        Extra admins are granted with the <code>SOCIAL_ADMINS</code> environment variable, listing usernames or PGP fingerprints.
      </p>
      <h3>What this site stores</h3>
      <p>
        Accounts are a username and a PGP public key. Posts are text. There are no image or file uploads. The site does not store IP addresses,
        user agents, or browser fingerprints.
      </p>
    </article>
  )
}
