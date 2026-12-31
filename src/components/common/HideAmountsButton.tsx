import React from 'react';
import { setAmountsHidden, useAmountsHidden } from '../../utils/hiddenAmounts';

/** The eye button: shows every figure on the page as dots, or shows them again */
const HideAmountsButton: React.FC = () => {
  const hidden = useAmountsHidden();
  return (
    <button type="button" onClick={() => setAmountsHidden(!hidden)}
      className={`btn btn-lg d-inline-flex align-items-center justify-content-center ${hidden ? 'btn-dark' : 'btn-outline-dark'}`}
      style={{ width: 56, height: 56, padding: 0 }}
      title={hidden ? 'Show the amounts' : 'Hide the amounts'} aria-label={hidden ? 'Show the amounts' : 'Hide the amounts'} aria-pressed={hidden}>
      <i className={`ti ${hidden ? 'ti-eye-off' : 'ti-eye'}`} style={{ fontSize: 30 }} />
    </button>
  );
};

export default HideAmountsButton;
