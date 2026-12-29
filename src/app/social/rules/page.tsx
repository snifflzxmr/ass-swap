import { socialShareMetadata } from '@/lib/social/metadata'

export function generateMetadata() {
  return socialShareMetadata({
    title: 'Leprechaun Social rules',
    description: 'House rules for Leprechaun Social, and how moderators handle reports.',
    path: '/social/rules',
    noindex: true
  })
}

export default function RulesPage() {
  return (
    <article className="social-panel prose">
      <h2>Leprechaun Social rules</h2>
      <p>Accounts are a username and a PGP key. These are the house rules.</p>
      <ol>
        <li>No child sexual abuse material or any sexual content involving minors. Zero tolerance, instant ban.</li>
        <li>No doxxing or posting people’s private info.</li>
        <li>No spam or scams.</li>
        <li>No impersonation.</li>
      </ol>
      <h3>Moderation</h3>
      <p>
        Use the Report button on a post or profile. Moderators can delete posts and ban accounts. The site owner handle is <code>snifflz</code>.
        Extra admins are granted with the <code>SOCIAL_ADMINS</code> environment variable, listing usernames or PGP fingerprints.
      </p>
      <h3>What this site stores</h3>
      <p>
        Accounts are a username and a PGP public key. Posts can include text and media. The site does not store IP addresses,
        user agents, or browser fingerprints.
      </p>
    </article>
  )
}
