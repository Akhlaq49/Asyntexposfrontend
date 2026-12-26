/**
 * The shop's name and contact details on everything printed or shared: reports, invoices, receipts,
 * the PDFs sent on WhatsApp. Change them here; no other file needs editing.
 */
export const BRAND = {
  /** written where the logos used to be */
  name: 'NovaPhonesBWP',
  city: 'Bahawalpur',
  addressLines: ['Shop No. 9, First Floor, Haroon Mall, Circular Road', 'Trust Colony, Bahawalpur'],
  phone: '0311 1183331',
  /** the letterhead name, the footer band and the stamp */
  color: '#c2410c',
};

/** The address on one line (small receipts) */
export const brandAddress = () => BRAND.addressLines.join(', ');
