import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AmountUnit, MarketIndex, StockQuote } from '../../shared/types';
import { getAshareTradingSession } from '../../shared/domain/marketBreadth';
import {
  changeClass,
  formatAmount,
  formatBeijingTimestamp,
  formatPeRatio,
  formatPercent,
  formatPrice,
  formatSigned,
  formatVolume,
  priceVsPrevClass,
} from '../utils/format';

interface QuoteStatusLineProps {
  observedAt?: string | null;
  isGlobal?: boolean;
  isStreaming?: boolean;
}

export const QuoteStatusLine: React.FC<QuoteStatusLineProps> = ({
  observedAt,
  isGlobal = false,
  isStreaming = false,
}) => {
  const session = getAshareTradingSession();
  const statusText = isGlobal
    ? isStreaming
      ? '实时推送中'
      : '全球行情'
    : session.isLive
      ? '交易中'
      : session.label;

  return (
    <div className="quote-status-line tabular">
      <span
        className={isStreaming || (!isGlobal && session.isLive) ? 'live-pulse-dot' : 'status-dot idle'}
        style={{ width: 6, height: 6 }}
      />
      <span>{statusText}</span>
      <span>{formatBeijingTimestamp(observedAt)} 北京时间</span>
    </div>
  );
};

interface StockMetricsProps {
  quote?: StockQuote;
  amountUnit: AmountUnit;
  priceDigits?: number;
  volumeUnit?: string;
  isIndex?: boolean;
  compact?: boolean;
}

export const StockQuoteMetricsStrip: React.FC<StockMetricsProps> = ({
  quote,
  amountUnit,
  priceDigits = 2,
  volumeUnit = '手',
  isIndex = false,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const prev = quote?.previousClose;
  const computedAmp =
    quote?.amplitude !== null && quote?.amplitude !== undefined
      ? quote.amplitude
      : prev && prev > 0 && quote && quote.high > 0 && quote.low > 0
        ? ((quote.high - quote.low) / prev) * 100
        : null;

  const hasSecondary = Boolean(
    !isIndex &&
      quote &&
      (quote.pbRatio !== null ||
        quote.volumeRatio !== null ||
        quote.amplitude !== null ||
        quote.floatMarketCap !== null),
  );

  return (
    <div>
      <div
        className="quote-grid-3x3"
        style={compact ? { marginTop: 9, paddingTop: 9 } : undefined}
      >
        {/* Row 1 */}
        <div className="quote-grid-cell">
          <span className="quote-grid-label">今开</span>
          <span className={`quote-grid-val tabular ${priceVsPrevClass(quote?.open, prev)}`}>
            {formatPrice(quote?.open, priceDigits)}
          </span>
        </div>
        <div className="quote-grid-cell">
          <span className="quote-grid-label">最高</span>
          <span className={`quote-grid-val tabular ${priceVsPrevClass(quote?.high, prev)}`}>
            {formatPrice(quote?.high, priceDigits)}
          </span>
        </div>
        <div className="quote-grid-cell">
          <span className="quote-grid-label">成交量</span>
          <span className="quote-grid-val tabular">{formatVolume(quote?.volume, volumeUnit)}</span>
        </div>

        {/* Row 2 */}
        <div className="quote-grid-cell">
          <span className="quote-grid-label">昨收</span>
          <span className="quote-grid-val tabular">{formatPrice(prev, priceDigits)}</span>
        </div>
        <div className="quote-grid-cell">
          <span className="quote-grid-label">最低</span>
          <span className={`quote-grid-val tabular ${priceVsPrevClass(quote?.low, prev)}`}>
            {formatPrice(quote?.low, priceDigits)}
          </span>
        </div>
        <div className="quote-grid-cell">
          <span className="quote-grid-label">成交额</span>
          <span className="quote-grid-val tabular">{formatAmount(quote?.amount, amountUnit)}</span>
        </div>

        {/* Row 3 */}
        {isIndex ? (
          <>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">涨跌额</span>
              <span className={`quote-grid-val tabular ${changeClass(quote?.change)}`}>
                {formatSigned(quote?.change, priceDigits)}
              </span>
            </div>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">涨跌幅</span>
              <span className={`quote-grid-val tabular ${changeClass(quote?.changePercent)}`}>
                {formatPercent(quote?.changePercent)}
              </span>
            </div>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">振幅</span>
              <span className="quote-grid-val tabular">
                {computedAmp !== null ? `${computedAmp.toFixed(2)}%` : '--'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">换手率</span>
              <span className="quote-grid-val tabular">
                {quote?.turnoverRate !== null && quote?.turnoverRate !== undefined
                  ? `${quote.turnoverRate.toFixed(2)}%`
                  : '--'}
              </span>
            </div>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">市盈(TTM)</span>
              <span className="quote-grid-val tabular">{formatPeRatio(quote?.peRatio)}</span>
            </div>
            <div className="quote-grid-cell">
              <span className="quote-grid-label">总市值</span>
              <span className="quote-grid-val tabular">
                {formatAmount(quote?.totalMarketCap, amountUnit)}
              </span>
            </div>
          </>
        )}
      </div>

      {hasSecondary && expanded && (
        <div className="quote-grid-extra">
          <div className="quote-grid-cell">
            <span className="quote-grid-label">市净率</span>
            <span className="quote-grid-val tabular">
              {quote?.pbRatio !== null && quote?.pbRatio !== undefined
                ? quote.pbRatio.toFixed(2)
                : '--'}
            </span>
          </div>
          <div className="quote-grid-cell">
            <span className="quote-grid-label">振幅 / 量比</span>
            <span className="quote-grid-val tabular">
              {quote?.amplitude !== null && quote?.amplitude !== undefined
                ? `${quote.amplitude.toFixed(2)}%`
                : '--'}{' '}
              / {quote?.volumeRatio !== null && quote?.volumeRatio !== undefined ? quote.volumeRatio.toFixed(2) : '--'}
            </span>
          </div>
          <div className="quote-grid-cell">
            <span className="quote-grid-label">流通市值</span>
            <span className="quote-grid-val tabular">
              {formatAmount(quote?.floatMarketCap, amountUnit)}
            </span>
          </div>
        </div>
      )}

      {hasSecondary && (
        <div className="quote-more-row">
          <button
            type="button"
            className="quote-more-btn"
            onClick={() => setExpanded((e) => !e)}
          >
            <span>{expanded ? '收起次级指标' : '市净率 / 振幅 / 流通市值'}</span>
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      )}
    </div>
  );
};

interface IndexMetricsProps {
  index: MarketIndex;
  amountUnit: AmountUnit;
  volumeUnit?: string;
}

export const IndexQuoteMetricsStrip: React.FC<IndexMetricsProps> = ({
  index,
  amountUnit,
  volumeUnit = '手',
}) => {
  const prev = index.previousClose;
  const amplitude =
    prev > 0 && index.high > 0 && index.low > 0
      ? ((index.high - index.low) / prev) * 100
      : null;

  return (
    <div className="quote-grid-3x3">
      {/* Row 1 */}
      <div className="quote-grid-cell">
        <span className="quote-grid-label">今开</span>
        <span className={`quote-grid-val tabular ${priceVsPrevClass(index.open, prev)}`}>
          {formatPrice(index.open)}
        </span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">最高</span>
        <span className={`quote-grid-val tabular ${priceVsPrevClass(index.high, prev)}`}>
          {formatPrice(index.high)}
        </span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">成交量</span>
        <span className="quote-grid-val tabular">
          {index.volume > 0 ? formatVolume(index.volume, volumeUnit) : '--'}
        </span>
      </div>

      {/* Row 2 */}
      <div className="quote-grid-cell">
        <span className="quote-grid-label">昨收</span>
        <span className="quote-grid-val tabular">{formatPrice(prev)}</span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">最低</span>
        <span className={`quote-grid-val tabular ${priceVsPrevClass(index.low, prev)}`}>
          {formatPrice(index.low)}
        </span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">成交额</span>
        <span className="quote-grid-val tabular">
          {index.amount > 0 ? formatAmount(index.amount, amountUnit) : '--'}
        </span>
      </div>

      {/* Row 3 */}
      <div className="quote-grid-cell">
        <span className="quote-grid-label">涨跌额</span>
        <span className={`quote-grid-val tabular ${changeClass(index.change)}`}>
          {formatSigned(index.change)}
        </span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">涨跌幅</span>
        <span className={`quote-grid-val tabular ${changeClass(index.changePercent)}`}>
          {formatPercent(index.changePercent)}
        </span>
      </div>
      <div className="quote-grid-cell">
        <span className="quote-grid-label">振幅</span>
        <span className="quote-grid-val tabular">
          {amplitude !== null ? `${amplitude.toFixed(2)}%` : '--'}
        </span>
      </div>
    </div>
  );
};
