// Metadata for the named developer resources at /developers/<slug>. Split from
// the document bodies (src/lib/agent/developer-docs.ts) so the developer portal
// can link to them without importing the content it is itself a source for.

export interface DeveloperTopic {
  slug: string
  title: string
  navTitle: string
  description: string
  keywords: string[]
}

export const DEVELOPER_TOPICS: DeveloperTopic[] = [
  {
    slug: 'quickstart',
    title: 'ass-swap API Quickstart | First Swap Quote in One Request',
    navTitle: 'Quickstart',
    description:
      'Fetch your first ass-swap quote in one request: MCP endpoint, asset notation, 1e8 base units, and prefilled swap links. No API key required.',
    keywords: ['ass-swap quickstart', 'THORChain swap quote API', 'THORChain API tutorial']
  },
  {
    slug: 'api',
    title: 'ass-swap REST API Reference | OpenAPI, Errors, Idempotency',
    navTitle: 'REST API reference',
    description:
      'Reference for the ass-swap public REST API: endpoints, OpenAPI 3.1 description, JSON error format, Idempotency-Key support, rate limits, versioning, and sandbox.',
    keywords: ['ass-swap API', 'THORChain REST API', 'THORChain OpenAPI', 'THORChain API reference']
  },
  {
    slug: 'mcp',
    title: 'ass-swap MCP Server | Model Context Protocol Tools for AI Agents',
    navTitle: 'MCP server',
    description:
      'Connect ass-swap integrations to the canonical THORChain MCP server: registry identity, Streamable HTTP and SSE, quote_swap, list_pools, get_network_summary, and live schemas.',
    keywords: ['THORChain MCP server', 'ass-swap MCP', 'Model Context Protocol crypto', 'THORChain AI agent tools']
  },
  {
    slug: 'auth',
    title: 'ass-swap API Authentication | Anonymous Access and Partner API Keys',
    navTitle: 'Authentication',
    description:
      'How authentication works on ass-swap: the MCP server and support APIs need no key, token, or OAuth, and free aggregator API keys come from the affiliate program.',
    keywords: ['ass-swap authentication', 'THORChain API key', 'THORChain MCP no auth', 'agent auth']
  },
  {
    slug: 'sdks',
    title: 'ass-swap SDKs | TypeScript, Python and Go Clients',
    navTitle: 'SDKs',
    description:
      'ass-swap client libraries for TypeScript, Python, and Go: swap-building SDKs, core MCP protocol data, and public REST support endpoints.',
    keywords: ['THORChain SDK', 'ass-swap SDK', 'THORChain TypeScript client', 'THORChain Python client']
  },
  {
    slug: 'webhooks',
    title: 'ass-swap Webhooks and Event Polling | Tracking Swap State',
    navTitle: 'Webhooks and events',
    description:
      'ass-swap emits no webhooks. How to track swap and protocol state instead: THORNode transaction status, Midgard actions, inbound addresses, and MCP polling.',
    keywords: ['THORChain webhooks', 'THORChain swap status', 'THORChain transaction tracking']
  }
]
