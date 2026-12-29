export function PgpDecryptHelp() {
  return (
    <div className="social-help">
      <p className="font-medium">Decrypt on your own machine. The private key never touches this site.</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        <li>
          Save the encrypted block to a file, for example <code>challenge.asc</code>.
        </li>
        <li>
          GPG: <code>gpg --decrypt challenge.asc</code>
        </li>
        <li>Kleopatra: Decrypt/Verify, paste or open the block, then copy the <code>Code:</code> line.</li>
        <li>PGPony: Decrypt, paste the block, unlock with your key, then copy the code.</li>
        <li>Paste the code, or the whole decrypted block, below. You can also clearsign the challenge text with <code>gpg --clearsign</code>.</li>
      </ol>
    </div>
  )
}
