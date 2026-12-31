import React from 'react';
import { profitOf } from '../../utils/profit';

const rs = (n: number) => `Rs ${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/**
 * Stock In: a clear line under the prices with what the shop makes when it sells at the sale price typed
 * (sale price - purchase price), green for a profit, red for a loss. Nothing until both prices are typed.
 */
const ProfitLine: React.FC<{ purchase: string; sale: string; quantity?: number; className?: string }> = ({ purchase, sale, quantity = 1, className = '' }) => {
  const p = profitOf(purchase, sale, quantity);
  if (!p) {
    return (
      <div className={`small text-muted ${className}`}>
        <i className="ti ti-calculator me-1"></i>Type the purchase price and the sale price to see the profit.
      </div>
    );
  }
  const many = quantity > 1;
  const pct = p.percent != null ? ` (${Math.abs(p.percent)}%)` : '';
  if (p.perPiece === 0) {
    return (
      <div className={`alert alert-warning py-2 px-3 mb-0 fw-semibold ${className}`} role="status">
        <i className="ti ti-equal me-1"></i>No profit: the sale price is the same as the purchase price.
      </div>
    );
  }
  const gain = p.perPiece > 0;
  return (
    <div className={`alert ${gain ? 'alert-success' : 'alert-danger'} py-2 px-3 mb-0 fs-6 fw-bold ${className}`} role="status">
      <i className={`ti ${gain ? 'ti-trending-up' : 'ti-trending-down'} me-1`}></i>
      {gain ? 'Profit' : 'Loss'}: {rs(p.perPiece)}{pct}{many ? ' per piece' : ''}
      {many && <> · {rs(p.total)} on {quantity} pieces</>}
      {!gain && <span className="fw-normal"> - the sale price is lower than the purchase price.</span>}
    </div>
  );
};

export default ProfitLine;
