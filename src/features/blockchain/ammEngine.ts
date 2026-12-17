export type SwapDirection = 'act_to_usdc' | 'usdc_to_act';

export const DEFAULT_POOL_ACT = 10_000;
export const DEFAULT_POOL_USDC = 8_500;
export const AMM_FEE_RATE = 0.003;
export const USD_TO_IDR_RATE = 16_200;

export interface AmmQuoteInput {
  readonly direction: SwapDirection;
  readonly amountIn: number;
  readonly reserveAct: number;
  readonly reserveUsdc: number;
  readonly slippagePct: number;
}

export interface AmmQuoteResult {
  readonly valid: boolean;
  readonly amountOut: number;
  readonly minAmountOut: number;
  readonly feeAmount: number;
  readonly spotPriceActInUsdc: number;
  readonly executionPrice: number;
  readonly priceImpactPct: number;
  readonly estimatedIdr: number;
}

export function getSpotPriceActInUsdc(reserveAct: number, reserveUsdc: number): number {
  if (!Number.isFinite(reserveAct) || !Number.isFinite(reserveUsdc) || reserveAct <= 0) {
    return DEFAULT_POOL_USDC / DEFAULT_POOL_ACT;
  }
  return reserveUsdc / reserveAct;
}

export function calculateAmmQuote(input: AmmQuoteInput): AmmQuoteResult {
  const { direction, amountIn, reserveAct, reserveUsdc, slippagePct } = input;
  const spotPriceActInUsdc = getSpotPriceActInUsdc(reserveAct, reserveUsdc);

  if (!Number.isFinite(amountIn) || amountIn <= 0 || reserveAct <= 0 || reserveUsdc <= 0) {
    return {
      valid: false,
      amountOut: 0,
      minAmountOut: 0,
      feeAmount: 0,
      spotPriceActInUsdc,
      executionPrice: 0,
      priceImpactPct: 0,
      estimatedIdr: 0,
    };
  }

  const reserveIn = direction === 'act_to_usdc' ? reserveAct : reserveUsdc;
  const reserveOut = direction === 'act_to_usdc' ? reserveUsdc : reserveAct;

  const feeAmount = amountIn * AMM_FEE_RATE;
  const amountInAfterFee = amountIn - feeAmount;
  const amountOut = (amountInAfterFee * reserveOut) / (reserveIn + amountInAfterFee);

  const clampedSlippage = Math.max(0.1, Math.min(10, slippagePct));
  const minAmountOut = amountOut * (1 - clampedSlippage / 100);

  const idealSpotOutPerIn = reserveOut / reserveIn;
  const executionPrice = amountOut / amountIn;
  const priceImpactPct =
    idealSpotOutPerIn > 0
      ? Math.max(0, ((idealSpotOutPerIn - executionPrice) / idealSpotOutPerIn) * 100)
      : 0;

  const usdcValue = direction === 'act_to_usdc' ? amountOut : amountIn;
  const estimatedIdr = usdcValue * USD_TO_IDR_RATE;

  return {
    valid: Number.isFinite(amountOut) && amountOut > 0 && amountOut < reserveOut,
    amountOut,
    minAmountOut,
    feeAmount,
    spotPriceActInUsdc,
    executionPrice,
    priceImpactPct,
    estimatedIdr,
  };
}
