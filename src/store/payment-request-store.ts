import { create } from 'zustand'
import type { GetPaidRequest } from '@/lib/get-paid/request'

type PaymentRequestState = {
  request: GetPaidRequest | null
  setRequest: (request: GetPaidRequest | null) => void
}

// In-memory only. The shareable link is the store; nothing is written to
// localStorage, a cookie, or the server.
export const usePaymentRequestStore = create<PaymentRequestState>(set => ({
  request: null,
  setRequest: request => set({ request })
}))

export const usePaymentRequest = () => usePaymentRequestStore(state => state.request)
export const useSetPaymentRequest = () => usePaymentRequestStore(state => state.setRequest)
