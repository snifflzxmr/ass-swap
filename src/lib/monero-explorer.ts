// Owner's Monero block explorer. One onion address, so the menu tile, the
// footer, and the no-JavaScript pages cannot drift apart. The explorer reads
// the owner's own node. A normal browser cannot open a .onion URL.

export const MONERO_EXPLORER_ONION = 'eye3kdszj7mdm5xftmhtpiqhdiuiovlbs3i7coch4a6blhbjzfkaisid.onion'

export const MONERO_EXPLORER_URL = `http://${MONERO_EXPLORER_ONION}/`

export const MONERO_EXPLORER_OPEN_HINT = 'Open in Tor Browser'
