import { act, renderHook, waitFor } from '@testing-library/react-native'

const mockPayServiceStatus = jest.fn()
const mockStartPayment = jest.fn()
const mockIsPaymentInProgress = jest.fn()

jest.mock('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: jest.fn(() => ({
      payServiceStatus: (...args: any[]) => mockPayServiceStatus(...args),
      startPayment: (...args: any[]) => mockStartPayment(...args),
      isPaymentInProgress: (...args: any[]) => mockIsPaymentInProgress(...args),
    })),
  },
}))

import {
  usePaymentCheckout,
  type UsePaymentCheckoutConfig,
} from '../usePaymentCheckout'
import { PAYMENT_IN_PROGRESS_RESULT as IN_PROGRESS_RESULT } from '../../paymentHandler'
import { PaymentError } from '../../errors'
import type {
  AutomaticReloadPaymentRequest,
  DeferredPaymentRequest,
  RecurringPaymentRequest,
  StartPaymentOptions,
} from '../../types'

const CANCELLED_RESULT = {
  status: 'cancelled',
  code: 'CANCELLED',
  success: false,
  error: 'Payment cancelled by user',
}

const DAY = 24 * 60 * 60 * 1000
const inDays = (days: number) => new Date(Date.now() + days * DAY)

const subscription = (trialEnd: Date): RecurringPaymentRequest => ({
  description: 'Coffee Club membership',
  managementUrl: 'https://example.com/membership',
  trialBilling: {
    label: 'Free trial',
    amount: '0.00',
    intervalUnit: 'day',
    intervalCount: 7,
    endDate: trialEnd,
  },
  regularBilling: {
    label: 'Coffee Club Monthly',
    amount: '9.99',
    intervalUnit: 'month',
  },
})

const booking = (date: Date): DeferredPaymentRequest => ({
  description: 'Seaside Hotel, 2 nights',
  managementUrl: 'https://example.com/bookings',
  deferredBilling: { label: 'Room', amount: '240.00', date },
})

const topUp = (amount: string): AutomaticReloadPaymentRequest => ({
  description: 'Coffee card auto top-up',
  managementUrl: 'https://example.com/card',
  automaticReloadBilling: {
    label: 'Coffee Card Top-Up',
    amount,
    thresholdAmount: '5.00',
  },
})

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('usePaymentCheckout integration', () => {
  beforeEach(() => {
    mockPayServiceStatus.mockReset()
    mockPayServiceStatus.mockResolvedValue({
      isSupported: true,
      hasActiveCard: true,
    })
    mockStartPayment.mockReset()
    mockIsPaymentInProgress.mockReset().mockReturnValue(false)
  })

  const renderCheckout = () => renderHook(() => usePaymentCheckout({}))

  // A new config object on every render, as an inline literal would be.
  const renderWithConfig = (initialProps: UsePaymentCheckoutConfig) =>
    renderHook(
      (props: UsePaymentCheckoutConfig) => usePaymentCheckout({ ...props }),
      { initialProps }
    )

  it('manages cart operations and total correctly', async () => {
    const { result } = renderCheckout()

    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false)
    })

    act(() => {
      result.current.addItem('Coffee', 4.5)
      result.current.addItems([
        { label: 'Sandwich', amount: 8.25 },
        { label: 'Tip', amount: 1.25, type: 'pending' },
      ])
    })

    expect(result.current.items).toEqual([
      { label: 'Coffee', amount: 4.5, type: 'final' },
      { label: 'Sandwich', amount: 8.25, type: 'final' },
      { label: 'Tip', amount: 1.25, type: 'pending' },
    ])
    expect(result.current.total).toBeCloseTo(14)

    act(() => {
      result.current.updateItem(0, { amount: 5 })
    })
    expect(result.current.items[0]?.amount).toBe(5)
    expect(result.current.total).toBeCloseTo(14.5)

    act(() => {
      result.current.removeItem(1)
    })
    expect(result.current.items.map((item) => item.label)).toEqual([
      'Coffee',
      'Tip',
    ])

    act(() => {
      result.current.clearItems()
    })
    expect(result.current.items).toEqual([])
    expect(result.current.total).toBe(0)
  })

  it('provides default fallback payment item when cart is empty', async () => {
    const { result } = renderCheckout()
    await waitFor(() => {
      expect(result.current.isCheckingStatus).toBe(false)
    })

    expect(result.current.paymentRequest.paymentItems).toEqual([
      { label: 'Total', amount: 0, type: 'final' },
    ])
    expect(result.current.paymentRequest.countryCode).toBe('US')
    expect(result.current.paymentRequest.currencyCode).toBe('USD')
    expect(result.current.paymentRequest.supportedNetworks).toEqual([
      'visa',
      'mastercard',
      'amex',
      'discover',
    ])
    expect(result.current.paymentRequest.merchantCapabilities).toEqual(['3DS'])
    expect(result.current.paymentRequest).not.toHaveProperty(
      'applePayMerchantIdentifier'
    )
    expect(result.current.paymentRequest).not.toHaveProperty('merchantName')
    expect(result.current.paymentRequest).not.toHaveProperty(
      'googlePayMerchantId'
    )
  })

  it('rejects startPayment when cart is empty', async () => {
    const { result } = renderCheckout()

    let paymentResult: any = 'not-called'
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual({
      status: 'failed',
      code: 'CONFIGURATION',
      success: false,
      error: 'Cart is empty',
    })
    expect(result.current.result).toEqual(paymentResult)
    expect(result.current.error).toBeInstanceOf(PaymentError)
    expect(result.current.error).toMatchObject({
      message: 'Cart is empty',
      code: 'CONFIGURATION',
    })
    expect(mockStartPayment).not.toHaveBeenCalled()
  })

  describe('later charges', () => {
    it('starts a subscription with an empty cart', async () => {
      mockStartPayment.mockResolvedValueOnce({
        status: 'success',
        success: true,
      })
      const trialEnd = inDays(7)
      const { result } = renderWithConfig({ recurring: subscription(trialEnd) })

      expect(result.current.paymentRequest.paymentItems).toEqual([])
      let paymentResult: any = null
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(paymentResult).toEqual({ status: 'success', success: true })
      expect(result.current.error).toBeNull()
      expect(mockStartPayment).toHaveBeenCalledTimes(1)
      const request = mockStartPayment.mock.calls[0][0]
      expect(request.paymentItems).toEqual([])
      expect(request.recurring).toMatchObject({
        description: 'Coffee Club membership',
        trialBilling: {
          label: 'Free trial',
          amount: '0.00',
          endDate: trialEnd,
        },
        regularBilling: { label: 'Coffee Club Monthly', amount: '9.99' },
      })
      expect(request.recurring.trialBilling.endDate).toBeInstanceOf(Date)
    })

    it.each([
      ['deferred', { deferred: booking(inDays(7)) }],
      ['automaticReload', { automaticReload: topUp('25.00') }],
    ] as const)(
      'starts a %s payment with an empty cart',
      async (key, config) => {
        mockStartPayment.mockResolvedValueOnce({ success: true })
        const { result } = renderWithConfig(config)

        await act(async () => {
          await result.current.startPayment()
        })

        expect(mockStartPayment).toHaveBeenCalledWith(
          expect.objectContaining({
            paymentItems: [],
            [key]: expect.any(Object),
          })
        )
      }
    )

    it('sends the cart as what is paid today', async () => {
      mockStartPayment.mockResolvedValueOnce({ success: true })
      const { result } = renderWithConfig({ automaticReload: topUp('25.00') })
      act(() => {
        result.current.addItem('Initial load', '25.00')
      })

      await act(async () => {
        await result.current.startPayment()
      })

      expect(mockStartPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentItems: [
            { label: 'Initial load', amount: '25.00', type: 'final' },
          ],
        })
      )
    })

    it('fails without opening the sheet when the request is invalid', async () => {
      const { result } = renderWithConfig({
        recurring: subscription(inDays(7)),
        deferred: booking(inDays(7)),
      })

      let paymentResult: any = null
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(paymentResult).toMatchObject({
        status: 'failed',
        code: 'CONFIGURATION',
        error: 'Set at most one of recurring, deferred and automaticReload',
      })
      expect(result.current.error).toMatchObject({ code: 'CONFIGURATION' })
      expect(mockStartPayment).not.toHaveBeenCalled()
    })

    it('fails when a date has passed by the time the payer taps', async () => {
      const { result } = renderWithConfig({
        deferred: booking(new Date(Date.now() - DAY)),
      })

      let paymentResult: any = null
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(paymentResult).toMatchObject({
        status: 'failed',
        code: 'CONFIGURATION',
      })
      expect(paymentResult.error).toMatch(
        /^deferred\.deferredBilling\.date must be in the future/
      )
      expect(mockStartPayment).not.toHaveBeenCalled()
    })
  })

  it('handles successful payments', async () => {
    const nativeSuccess = { status: 'success', success: true }
    mockStartPayment.mockResolvedValueOnce(nativeSuccess)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Coffee', 4.99)
    })

    let paymentResult: any = null
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(mockStartPayment).toHaveBeenCalledTimes(1)
    expect(mockStartPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentItems: [{ label: 'Coffee', amount: '4.99', type: 'final' }],
      })
    )
    expect(paymentResult).toEqual(nativeSuccess)
    expect(result.current.result).toEqual(nativeSuccess)
    expect(result.current.error).toBeNull()
    expect(result.current.isProcessing).toBe(false)
  })

  it('sends the requested contact details only when configured', async () => {
    mockStartPayment.mockResolvedValue({ success: true })
    const { result, rerender } = renderHook(
      (config: Parameters<typeof usePaymentCheckout>[0]) =>
        usePaymentCheckout(config),
      { initialProps: {} }
    )

    act(() => {
      result.current.addItem('Coffee', 4.99)
    })
    await act(async () => {
      await result.current.startPayment()
    })

    const defaultRequest = mockStartPayment.mock.calls[0]?.[0]
    expect(defaultRequest).not.toHaveProperty('billingContactRequired')
    expect(defaultRequest).not.toHaveProperty('shippingContactRequired')
    expect(defaultRequest).not.toHaveProperty('emailRequired')
    expect(defaultRequest).not.toHaveProperty('phoneNumberRequired')

    rerender({
      billingContactRequired: true,
      shippingContactRequired: true,
      emailRequired: true,
      phoneNumberRequired: true,
    })
    await act(async () => {
      await result.current.startPayment()
    })

    expect(mockStartPayment.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        billingContactRequired: true,
        shippingContactRequired: true,
        emailRequired: true,
        phoneNumberRequired: true,
      })
    )
  })

  it('sends exact decimal strings for number and string amounts', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })
    const { result } = renderHook(() =>
      usePaymentCheckout({ currencyCode: 'USD' })
    )

    act(() => {
      result.current.addItems([
        { label: 'Book', amount: 19.99 },
        { label: 'Gift wrap', amount: '19.99' },
        { label: 'Discount', amount: '-5' },
      ])
    })

    expect(result.current.total).toBe(34.98)

    await act(async () => {
      await result.current.startPayment()
    })

    expect(mockStartPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentItems: [
          { label: 'Book', amount: '19.99', type: 'final' },
          { label: 'Gift wrap', amount: '19.99', type: 'final' },
          { label: 'Discount', amount: '-5.00', type: 'final' },
        ],
      })
    )
  })

  it.each([
    ['NaN', NaN, 'finite number or a decimal string'],
    ['a negative total', -1, 'must not be negative'],
    ['too many decimals for USD', 1.005, 'more than 2 decimal places'],
    ['float arithmetic noise', 0.1 + 0.2, 'more than 2 decimal places'],
  ])(
    'rejects %s before calling native code',
    async (_name, amount, message) => {
      const { result } = renderCheckout()

      act(() => {
        result.current.addItem('Order', amount)
      })

      let paymentResult: any = 'not-called'
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(paymentResult).toEqual({
        status: 'failed',
        code: 'CONFIGURATION',
        success: false,
        error: expect.stringContaining(message),
      })
      expect(result.current.result).toEqual(paymentResult)
      expect(result.current.error).toBeInstanceOf(PaymentError)
      expect(result.current.error?.message).toBe(paymentResult.error)
      expect(result.current.error).toHaveProperty('code', 'CONFIGURATION')
      expect(result.current.error?.cause).toBeInstanceOf(Error)
      expect(result.current.isProcessing).toBe(false)
      expect(mockStartPayment).not.toHaveBeenCalled()
    }
  )

  it('rejects decimals in zero-decimal currencies', async () => {
    const { result } = renderHook(() =>
      usePaymentCheckout({ currencyCode: 'JPY' })
    )

    act(() => {
      result.current.addItem('Ramen', '1200.5')
    })

    await act(async () => {
      await result.current.startPayment()
    })

    expect(result.current.error?.message).toContain(
      'more than 0 decimal places'
    )
    expect(mockStartPayment).not.toHaveBeenCalled()
  })

  it('replaces an earlier result when the next payment cannot start', async () => {
    const nativeSuccess = { status: 'success', success: true }
    mockStartPayment.mockResolvedValueOnce(nativeSuccess)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })
    await act(async () => {
      await result.current.startPayment()
    })
    expect(result.current.result).toEqual(nativeSuccess)

    act(() => {
      result.current.clearItems()
    })
    let paymentResult: any = 'not-called'
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toMatchObject({
      status: 'failed',
      code: 'CONFIGURATION',
    })
    expect(result.current.result).toEqual(paymentResult)
    expect(result.current.error).toHaveProperty('code', 'CONFIGURATION')
    expect(mockStartPayment).toHaveBeenCalledTimes(1)
  })

  it('starts the next payment after an amount is rejected', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 1.005)
    })
    await act(async () => {
      await result.current.startPayment()
    })
    expect(mockStartPayment).not.toHaveBeenCalled()

    act(() => {
      result.current.updateItem(0, { amount: '1.01' })
    })
    let paymentResult: any = null
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual({ success: true })
    expect(result.current.error).toBeNull()
    expect(mockStartPayment).toHaveBeenCalledTimes(1)
    expect(mockStartPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentItems: [{ label: 'Order', amount: '1.01', type: 'final' }],
      })
    )
  })

  it('sets an error when native payment response has success=false', async () => {
    const declined = {
      status: 'failed',
      code: 'PROVIDER_ERROR',
      success: false,
      error: 'Declined by issuer',
    }
    mockStartPayment.mockResolvedValueOnce(declined)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 9.99)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    expect(result.current.error).toBeInstanceOf(PaymentError)
    expect(result.current.error).toMatchObject({
      message: 'Declined by issuer',
      code: 'PROVIDER_ERROR',
    })
    expect(result.current.result).toEqual(declined)
  })

  it('uses UNKNOWN when a failed native result has no code', async () => {
    mockStartPayment.mockResolvedValueOnce({
      status: 'failed',
      success: false,
    })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 9.99)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    expect(result.current.error).toMatchObject({
      message: 'Payment failed',
      code: 'UNKNOWN',
    })
  })

  it('does not treat a cancel as an error', async () => {
    mockStartPayment.mockResolvedValueOnce(CANCELLED_RESULT)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 9.99)
    })

    let paymentResult: any = null
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual(CANCELLED_RESULT)
    expect(result.current.result?.status).toBe('cancelled')
    expect(result.current.result?.code).toBe('CANCELLED')
    expect(result.current.error).toBeNull()
    expect(result.current.isProcessing).toBe(false)
  })

  it('clears the previous error when the next payment is cancelled', async () => {
    mockStartPayment
      .mockResolvedValueOnce({
        status: 'failed',
        code: 'PROVIDER_ERROR',
        success: false,
        error: 'Declined by issuer',
      })
      .mockResolvedValueOnce(CANCELLED_RESULT)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 9.99)
    })
    await act(async () => {
      await result.current.startPayment()
    })
    expect(result.current.error).not.toBeNull()

    await act(async () => {
      await result.current.startPayment()
    })

    expect(result.current.error).toBeNull()
    expect(result.current.result).toEqual(CANCELLED_RESULT)
  })

  it('forwards Apple Pay override and Google Pay config when provided', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() =>
      usePaymentCheckout({
        applePayMerchantIdentifier: 'merchant.com.apple.override',
        googlePayMerchantId: 'google-pay-merchant-id',
        googlePayEnvironment: 'PRODUCTION',
        googlePayGateway: 'stripe',
        googlePayGatewayMerchantId: 'gateway-merchant-id',
      })
    )

    act(() => {
      result.current.addItem('Order', 12)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    expect(mockStartPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        applePayMerchantIdentifier: 'merchant.com.apple.override',
        googlePayMerchantId: 'google-pay-merchant-id',
        googlePayEnvironment: 'PRODUCTION',
        googlePayGateway: 'stripe',
        googlePayGatewayMerchantId: 'gateway-merchant-id',
      })
    )
  })

  it('sends the total label and item kinds', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() =>
      usePaymentCheckout({ totalLabel: 'Razem' })
    )

    act(() => {
      result.current.addItems([
        { label: 'Coffee', amount: 10 },
        { label: 'VAT', amount: 2.3, kind: 'tax' },
      ])
    })

    await act(async () => {
      await result.current.startPayment()
    })

    const [request] = mockStartPayment.mock.calls[0]
    expect(request.totalLabel).toBe('Razem')
    expect(request.paymentItems).toEqual([
      { label: 'Coffee', amount: '10.00', type: 'final' },
      { label: 'VAT', amount: '2.30', type: 'final', kind: 'tax' },
    ])
  })

  it('sends the Google Pay checkout option', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() =>
      usePaymentCheckout({ googlePayCheckoutOption: 'continueToReview' })
    )

    act(() => {
      result.current.addItem('Coffee', 10)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    const [request] = mockStartPayment.mock.calls[0]
    expect(request.googlePayCheckoutOption).toBe('continueToReview')
  })

  it('sends the Google Pay tokenization', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() =>
      usePaymentCheckout({
        googlePayTokenization: { type: 'direct', publicKey: 'key' },
      })
    )

    act(() => {
      result.current.addItem('Coffee', 10)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    const [request] = mockStartPayment.mock.calls[0]
    expect(request.googlePayTokenization).toEqual({
      type: 'direct',
      publicKey: 'key',
    })
  })

  it('sends the Google Pay gateway parameters', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() =>
      usePaymentCheckout({
        googlePayGateway: 'stripe',
        googlePayGatewayParameters: {
          'stripe:version': '2018-10-31',
          'stripe:publishableKey': 'pk_test_123',
        },
      })
    )

    act(() => {
      result.current.addItem('Coffee', 10)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    const [request] = mockStartPayment.mock.calls[0]
    expect(request.googlePayGateway).toBe('stripe')
    expect(request).not.toHaveProperty('googlePayGatewayMerchantId')
    expect(request.googlePayGatewayParameters).toEqual({
      'stripe:version': '2018-10-31',
      'stripe:publishableKey': 'pk_test_123',
    })
  })

  it('leaves the Google Pay checkout option out when not set', async () => {
    mockStartPayment.mockResolvedValueOnce({ success: true })

    const { result } = renderHook(() => usePaymentCheckout({}))

    act(() => {
      result.current.addItem('Coffee', 10)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    const [request] = mockStartPayment.mock.calls[0]
    expect(request).not.toHaveProperty('googlePayCheckoutOption')
  })

  describe('identity across re-renders', () => {
    // These tests end synchronously: a status check settling after them would
    // update the hook outside act.
    beforeEach(() => {
      mockPayServiceStatus.mockReturnValue(new Promise(() => {}))
    })

    it('keeps paymentRequest and startPayment with an inline config', () => {
      const { result, rerender } = renderHook(() =>
        usePaymentCheckout({
          merchantName: 'Store',
          countryCode: 'US',
          currencyCode: 'USD',
          supportedNetworks: ['visa', 'mastercard'],
          merchantCapabilities: ['3DS'],
          onAuthorize: async () => ({ status: 'success' }),
        })
      )
      act(() => {
        result.current.addItem('Coffee', 4.99)
      })
      const { paymentRequest, startPayment } = result.current

      rerender(undefined)

      expect(result.current.paymentRequest).toBe(paymentRequest)
      expect(result.current.startPayment).toBe(startPayment)
    })

    it('keeps paymentRequest when the same config has its keys in another order', () => {
      const { result, rerender } = renderWithConfig({
        countryCode: 'PL',
        currencyCode: 'PLN',
      })
      const { paymentRequest } = result.current

      rerender({ currencyCode: 'PLN', countryCode: 'PL' })

      expect(result.current.paymentRequest).toBe(paymentRequest)
    })

    type RequestConfig = Omit<
      UsePaymentCheckoutConfig,
      keyof StartPaymentOptions
    >

    // A row for every field: a new config field fails typecheck until it has one.
    const configChanges: {
      [K in keyof RequestConfig]-?: readonly [
        NonNullable<RequestConfig[K]>,
        NonNullable<RequestConfig[K]>,
      ]
    } = {
      merchantName: ['Store A', 'Store B'],
      totalLabel: ['Total', 'Razem'],
      countryCode: ['US', 'PL'],
      currencyCode: ['USD', 'EUR'],
      supportedNetworks: [['visa', 'amex'], ['visa']],
      merchantCapabilities: [['3DS'], ['3DS', 'EMV']],
      applePayMerchantIdentifier: ['merchant.a', 'merchant.b'],
      googlePayMerchantId: ['merchant-a', 'merchant-b'],
      googlePayEnvironment: ['TEST', 'PRODUCTION'],
      googlePayGateway: ['stripe', 'adyen'],
      googlePayGatewayMerchantId: ['gateway-a', 'gateway-b'],
      googlePayGatewayParameters: [
        { 'stripe:version': '2018-10-31' },
        { 'stripe:version': '2018-10-31', 'stripe:publishableKey': 'pk_123' },
      ],
      googlePayTokenization: [
        { type: 'gateway' },
        {
          type: 'direct',
          publicKey:
            'BOdoXP+9Aq473SnGwg3JU1aiNpsd9vH2ognq4PtDtlLGa3Kj8TPf+jaQNPyDSkh3JUhiS0KyrrlWhAgNZKHYF2Y=',
        },
      ],
      googlePayAllowedAuthMethods: [
        ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
        ['CRYPTOGRAM_3DS'],
      ],
      googlePayAllowPrepaidCards: [true, false],
      googlePayAssuranceDetailsRequired: [false, true],
      googlePayCheckoutOption: ['default', 'completeImmediatePurchase'],
      billingContactRequired: [false, true],
      shippingContactRequired: [false, true],
      emailRequired: [false, true],
      phoneNumberRequired: [false, true],
      couponCode: ['WELCOME', 'SAVE10'],
      recurring: [subscription(inDays(7)), subscription(inDays(14))],
      deferred: [booking(inDays(7)), booking(inDays(14))],
      automaticReload: [topUp('25.00'), topUp('50.00')],
    }

    it.each(Object.entries(configChanges))(
      'compares %s by value',
      (key, [before, after]) => {
        const { result, rerender } = renderWithConfig({
          [key]: structuredClone(before),
        })
        const initial = result.current

        rerender({ [key]: structuredClone(before) })
        expect(result.current.paymentRequest).toBe(initial.paymentRequest)
        expect(result.current.startPayment).toBe(initial.startPayment)

        rerender({ [key]: after })
        expect(result.current.paymentRequest).not.toBe(initial.paymentRequest)
        expect(result.current.paymentRequest).toHaveProperty(key, after)
        expect(result.current.startPayment).not.toBe(initial.startPayment)
      }
    )

    it('keeps the Date objects of the config', () => {
      const trialEnd = inDays(7)
      const { result, rerender } = renderWithConfig({
        recurring: subscription(trialEnd),
      })
      const initial = result.current
      expect(
        initial.paymentRequest.recurring?.trialBilling?.endDate
      ).toBeInstanceOf(Date)

      // Another Date at the same time is the same config.
      rerender({ recurring: subscription(new Date(trialEnd.getTime())) })
      expect(result.current.paymentRequest).toBe(initial.paymentRequest)
      expect(result.current.startPayment).toBe(initial.startPayment)

      const later = new Date(trialEnd.getTime() + 1)
      rerender({ recurring: subscription(later) })
      expect(result.current.paymentRequest).not.toBe(initial.paymentRequest)
      expect(
        result.current.paymentRequest.recurring?.trialBilling?.endDate
      ).toBe(later)
      expect(result.current.startPayment).not.toBe(initial.startPayment)
    })

    it('ignores the key order of googlePayTokenization', () => {
      const { result, rerender } = renderWithConfig({
        googlePayTokenization: { type: 'direct', publicKey: 'key' },
      })
      const initial = result.current

      rerender({ googlePayTokenization: { publicKey: 'key', type: 'direct' } })
      expect(result.current.paymentRequest).toBe(initial.paymentRequest)
      expect(result.current.paymentRequest.googlePayTokenization).toEqual({
        type: 'direct',
        publicKey: 'key',
      })
    })

    it('ignores the key order of googlePayGatewayParameters', () => {
      const { result, rerender } = renderWithConfig({
        googlePayGatewayParameters: { 'stripe:version': 'v', 'a:b': 'c' },
      })
      const initial = result.current

      rerender({
        googlePayGatewayParameters: { 'a:b': 'c', 'stripe:version': 'v' },
      })
      expect(result.current.paymentRequest).toBe(initial.paymentRequest)
      expect(result.current.paymentRequest.googlePayGatewayParameters).toEqual({
        'stripe:version': 'v',
        'a:b': 'c',
      })
    })

    it('starts the payment with the config from the latest render', async () => {
      mockStartPayment.mockResolvedValueOnce({ success: true })
      const { result, rerender } = renderWithConfig({
        currencyCode: 'USD',
        supportedNetworks: ['visa', 'amex'],
      })
      act(() => {
        result.current.addItem('Order', 12)
      })

      rerender({ currencyCode: 'EUR', supportedNetworks: ['visa'] })
      await act(async () => {
        await result.current.startPayment()
      })

      expect(mockStartPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          currencyCode: 'EUR',
          supportedNetworks: ['visa'],
        })
      )
    })
  })

  describe('onAuthorize', () => {
    const token = {
      paymentMethod: { type: 'credit' },
      transactionIdentifier: 'apple-tx',
      paymentData: 'base64-token',
    }
    const details = { emailAddress: 'jane@example.com' }

    // Mirrors the native handlers: the merchant's outcome decides the result.
    const nativeWithAuthorization = async (_request: any, options?: any) => {
      try {
        const authorization = await options.onAuthorize(token, details)
        return authorization.status === 'success'
          ? { status: 'success', success: true, token, ...details }
          : {
              status: 'failed',
              code: 'PROVIDER_ERROR',
              success: false,
              error: authorization.error ?? 'Payment authorization failed',
            }
      } catch (err) {
        return {
          status: 'failed',
          code: 'PROVIDER_ERROR',
          success: false,
          error: (err as Error).message,
        }
      }
    }

    const renderWithAuthorize = (onAuthorize: jest.Mock) => {
      const rendered = renderHook(() => usePaymentCheckout({ onAuthorize }))
      act(() => {
        rendered.result.current.addItem('Order', 12)
      })
      return rendered
    }

    it('does not pass options when onAuthorize is not configured', async () => {
      mockStartPayment.mockResolvedValueOnce({ success: true })
      const { result } = renderCheckout()

      act(() => {
        result.current.addItem('Order', 12)
      })
      await act(async () => {
        await result.current.startPayment()
      })

      expect(mockStartPayment.mock.calls[0]).toHaveLength(1)
    })

    it('passes the token and contact details to onAuthorize and returns them on success', async () => {
      mockStartPayment.mockImplementationOnce(nativeWithAuthorization)
      const onAuthorize = jest.fn().mockResolvedValue({ status: 'success' })
      const { result } = renderWithAuthorize(onAuthorize)

      let paymentResult: any = null
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(onAuthorize).toHaveBeenCalledWith(token, details)
      expect(paymentResult).toEqual({
        status: 'success',
        success: true,
        token,
        emailAddress: 'jane@example.com',
      })
      expect(result.current.error).toBeNull()
      expect(mockStartPayment.mock.calls[0]?.[0].paymentItems).toEqual([
        { label: 'Order', amount: '12.00', type: 'final' },
      ])
    })

    it('reports a failure from onAuthorize as an error', async () => {
      mockStartPayment.mockImplementationOnce(nativeWithAuthorization)
      const onAuthorize = jest
        .fn()
        .mockResolvedValue({ status: 'failure', error: 'Card declined' })
      const { result } = renderWithAuthorize(onAuthorize)

      let paymentResult: any = null
      await act(async () => {
        paymentResult = await result.current.startPayment()
      })

      expect(paymentResult).toEqual({
        status: 'failed',
        code: 'PROVIDER_ERROR',
        success: false,
        error: 'Card declined',
      })
      expect(result.current.error?.message).toBe('Card declined')
    })

    it('hands native a Promise even when onAuthorize throws synchronously', async () => {
      mockStartPayment.mockImplementationOnce(nativeWithAuthorization)
      const onAuthorize = jest.fn(() => {
        throw new Error('Server unreachable')
      })
      const { result } = renderWithAuthorize(onAuthorize)

      await act(async () => {
        await result.current.startPayment()
      })

      const options = mockStartPayment.mock.calls[0]?.[1]
      const returned = options.onAuthorize(token)
      expect(returned).toBeInstanceOf(Promise)
      await expect(returned).rejects.toThrow('Server unreachable')
      expect(result.current.error?.message).toBe('Server unreachable')
    })

    it('keeps startPayment and calls the onAuthorize from the latest render', async () => {
      mockStartPayment.mockImplementationOnce(nativeWithAuthorization)
      const first = jest.fn().mockResolvedValue({ status: 'success' })
      const latest = jest.fn().mockResolvedValue({ status: 'success' })
      const { result, rerender } = renderWithConfig({ onAuthorize: first })
      act(() => {
        result.current.addItem('Order', 12)
      })
      const { startPayment } = result.current

      rerender({ onAuthorize: latest })
      expect(result.current.startPayment).toBe(startPayment)

      await act(async () => {
        await result.current.startPayment()
      })

      expect(latest).toHaveBeenCalledWith(token, details)
      expect(first).not.toHaveBeenCalled()
    })

    it('passes options only while onAuthorize is configured', async () => {
      mockStartPayment.mockResolvedValue({ success: true })
      const { result, rerender } = renderWithConfig({})
      act(() => {
        result.current.addItem('Order', 12)
      })

      rerender({ onAuthorize: jest.fn() })
      await act(async () => {
        await result.current.startPayment()
      })
      rerender({})
      await act(async () => {
        await result.current.startPayment()
      })

      expect(mockStartPayment.mock.calls[0]?.[1]).toEqual({
        onAuthorize: expect.any(Function),
      })
      expect(mockStartPayment.mock.calls[1]).toHaveLength(1)
    })

    it('keeps the onAuthorize a payment started with when it is removed mid-payment', async () => {
      const native = createDeferred<any>()
      mockStartPayment.mockReturnValueOnce(native.promise)
      const onAuthorize = jest.fn().mockResolvedValue({ status: 'success' })
      const { result, rerender } = renderWithConfig({ onAuthorize })
      act(() => {
        result.current.addItem('Order', 12)
      })

      let payment!: Promise<any>
      act(() => {
        payment = result.current.startPayment()
      })
      rerender({})
      await act(async () => {
        await mockStartPayment.mock.calls[0]?.[1].onAuthorize(token, details)
      })

      expect(onAuthorize).toHaveBeenCalledWith(token, details)

      await act(async () => {
        native.resolve({ success: true })
        await payment
      })
    })
  })

  describe('sheet callbacks', () => {
    const selection = { couponCode: 'SAVE10' }

    it('passes them to native, checked, without changing the cart', async () => {
      mockStartPayment.mockResolvedValueOnce({ success: true })
      const onCouponCodeChange = jest.fn(async () => ({
        paymentItems: [
          { label: 'Order', amount: 12, type: 'final' as const },
          { label: 'SAVE10', amount: -1.2, type: 'final' as const },
        ],
      }))
      const { result } = renderWithConfig({
        couponCode: 'WELCOME',
        onCouponCodeChange,
      })
      act(() => {
        result.current.addItem('Order', 12)
      })

      await act(async () => {
        await result.current.startPayment()
      })
      const [request, options] = mockStartPayment.mock.calls[0]!
      expect(request.couponCode).toBe('WELCOME')
      expect(Object.keys(options)).toEqual(['onCouponCodeChange'])
      let update: any
      await act(async () => {
        update = await options.onCouponCodeChange('SAVE10', selection)
      })

      expect(onCouponCodeChange).toHaveBeenCalledWith('SAVE10', selection)
      expect(update.paymentItems.map((item: any) => item.amount)).toEqual([
        '12.00',
        '-1.20',
      ])
      expect(result.current.items).toEqual([
        { label: 'Order', amount: 12, type: 'final' },
      ])
    })

    it('keeps the callbacks a payment started with', async () => {
      const native = createDeferred<any>()
      mockStartPayment.mockReturnValueOnce(native.promise)
      const first = jest.fn(async () => ({}))
      const { result, rerender } = renderWithConfig({
        onShippingAddressChange: first,
      })
      act(() => {
        result.current.addItem('Order', 12)
      })

      let payment!: Promise<any>
      act(() => {
        payment = result.current.startPayment()
      })
      rerender({ onShippingAddressChange: jest.fn(async () => ({})) })
      await act(async () => {
        await mockStartPayment.mock.calls[0]?.[1].onShippingAddressChange(
          { countryCode: 'US' },
          selection
        )
      })

      expect(first).toHaveBeenCalledWith({ countryCode: 'US' }, selection)

      await act(async () => {
        native.resolve({ success: true })
        await payment
      })
    })
  })

  it('uses generic error for non-Error thrown values', async () => {
    mockStartPayment.mockRejectedValueOnce('native crash')
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 12)
    })

    let paymentResult: any = 'not-null'
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual({
      status: 'failed',
      code: 'UNKNOWN',
      success: false,
      error: 'Payment processing failed',
    })
    expect(result.current.result).toEqual(paymentResult)
    expect(result.current.error).toBeInstanceOf(PaymentError)
    expect(result.current.error).toMatchObject({
      message: 'Payment processing failed',
      code: 'UNKNOWN',
      cause: 'native crash',
    })
  })

  it('wraps an Error thrown by native code, keeping its message', async () => {
    const nativeError = new Error('Bridge torn down')
    mockStartPayment.mockRejectedValueOnce(nativeError)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 12)
    })

    let paymentResult: any = 'not-null'
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual({
      status: 'failed',
      code: 'UNKNOWN',
      success: false,
      error: 'Bridge torn down',
    })
    expect(result.current.result).toEqual(paymentResult)
    expect(result.current.error).toBeInstanceOf(PaymentError)
    expect(result.current.error).toMatchObject({
      message: 'Bridge torn down',
      code: 'UNKNOWN',
    })
    expect(result.current.error?.cause).toBe(nativeError)
    expect(result.current.isProcessing).toBe(false)
  })

  it('resets transient checkout state', async () => {
    mockStartPayment.mockResolvedValueOnce({
      status: 'failed',
      code: 'PROVIDER_ERROR',
      success: false,
      error: 'Failed',
    })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 3)
    })
    await act(async () => {
      await result.current.startPayment()
    })

    expect(result.current.error).not.toBeNull()

    act(() => {
      result.current.reset()
    })

    expect(result.current.error).toBeNull()
    expect(result.current.result).toBeNull()
    expect(result.current.isProcessing).toBe(false)
  })

  it('starts one native payment when startPayment is called twice synchronously', async () => {
    const native = createDeferred<any>()
    mockStartPayment.mockReturnValueOnce(native.promise)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })

    let first!: Promise<any>
    let second: any
    await act(async () => {
      first = result.current.startPayment()
      second = await result.current.startPayment()
    })

    expect(mockStartPayment).toHaveBeenCalledTimes(1)
    expect(second).toEqual(IN_PROGRESS_RESULT)
    expect(result.current.isProcessing).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.result).toBeNull()

    const nativeSuccess = { status: 'success', success: true }
    await act(async () => {
      native.resolve(nativeSuccess)
      await first
    })

    await expect(first).resolves.toEqual(nativeSuccess)
    expect(result.current.result).toEqual(nativeSuccess)
    expect(result.current.isProcessing).toBe(false)
  })

  it('keeps the in-flight guard when reset() runs during a payment', async () => {
    const native = createDeferred<any>()
    mockStartPayment.mockReturnValueOnce(native.promise)
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })

    let first!: Promise<any>
    act(() => {
      first = result.current.startPayment()
    })
    act(() => {
      result.current.reset()
    })

    expect(result.current.isProcessing).toBe(true)

    let second: any
    await act(async () => {
      second = await result.current.startPayment()
    })

    expect(second).toEqual(IN_PROGRESS_RESULT)
    expect(mockStartPayment).toHaveBeenCalledTimes(1)

    await act(async () => {
      native.resolve({ success: true })
      await first
    })

    expect(result.current.isProcessing).toBe(false)
  })

  it('leaves its state alone when native reports a payment in progress', async () => {
    mockStartPayment.mockResolvedValueOnce({
      status: 'failed',
      code: 'PROVIDER_ERROR',
      success: false,
      error: 'Declined',
    })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })
    await act(async () => {
      await result.current.startPayment()
    })

    const previousResult = result.current.result
    const previousError = result.current.error
    mockIsPaymentInProgress.mockReturnValue(true)

    let paymentResult: any
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual(IN_PROGRESS_RESULT)
    expect(mockStartPayment).toHaveBeenCalledTimes(1)
    expect(result.current.result).toBe(previousResult)
    expect(result.current.error).toBe(previousError)
    expect(result.current.isProcessing).toBe(false)
  })

  it('reports a payment in progress before an empty cart', async () => {
    mockIsPaymentInProgress.mockReturnValue(true)
    const { result } = renderCheckout()

    let paymentResult: any
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual(IN_PROGRESS_RESULT)
    expect(result.current.error).toBeNull()
    expect(mockStartPayment).not.toHaveBeenCalled()
  })

  it('sets an error when the native progress check throws', async () => {
    mockIsPaymentInProgress.mockImplementation(() => {
      throw new Error('Native unavailable')
    })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })

    let paymentResult: any = 'not-called'
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(paymentResult).toEqual({
      status: 'failed',
      code: 'UNKNOWN',
      success: false,
      error: 'Native unavailable',
    })
    expect(result.current.result).toEqual(paymentResult)
    expect(result.current.error).toBeInstanceOf(PaymentError)
    expect(result.current.error).toMatchObject({
      message: 'Native unavailable',
      code: 'UNKNOWN',
    })
    expect(result.current.isProcessing).toBe(false)
    expect(mockStartPayment).not.toHaveBeenCalled()
  })

  it('accepts a new payment once the previous one settles', async () => {
    mockStartPayment
      .mockRejectedValueOnce(new Error('Native failure'))
      .mockResolvedValueOnce({ success: true })
    const { result } = renderCheckout()

    act(() => {
      result.current.addItem('Order', 5)
    })

    await act(async () => {
      await result.current.startPayment()
    })

    let paymentResult: any = null
    await act(async () => {
      paymentResult = await result.current.startPayment()
    })

    expect(mockStartPayment).toHaveBeenCalledTimes(2)
    expect(paymentResult).toEqual({ success: true })
  })
})
